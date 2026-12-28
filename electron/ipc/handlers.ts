import fs from "node:fs/promises";
import path from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  shell,
} from "electron";
import type { Platform } from "../../shared/ipc";
import { store } from "../store";
import {
  captureAppScreen,
  openInspectorForApp,
  pressRemoteKey,
  reloadAppLive,
  startAppConsole,
  stopAppConsole,
} from "../app-console";
import { getErrorMessage } from "../utils/errors";
import { handle, handleRaw, replyLog, sendTo } from "./handle";
import type { PlatformAdapter } from "../platforms/types";
import {
  tizenAdapter,
  listTizenProfiles,
  deleteTizenProfile,
} from "../platforms/tizen";
import { webosAdapter } from "../platforms/webos";
import { androidAdapter } from "../platforms/android";
import { endDebugSession } from "../platforms/common";
import { discoverTvs } from "../platforms/discovery";
import {
  cancelOperation,
  CancelledError,
  currentOperation,
  runCancellable,
} from "../utils/operation";
import { watchProject } from "../project-watcher";

const adapters: Record<Platform, PlatformAdapter> = {
  tizen: tizenAdapter,
  webos: webosAdapter,
  android: androidAdapter,
};

function adapterFor(platform: Platform): PlatformAdapter {
  const adapter = adapters[platform];
  if (!adapter) throw new Error(`Unknown platform: ${platform}`);
  return adapter;
}

/** Local time for file names, e.g. 2026-11-19-14-05-09. */
function fileStamp(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 19)
    .replace(/[T:]/g, "-");
}

/** Stops watching the project for auto-redeploy; one project is watched at a time. */
let stopProjectWatch: () => void = () => undefined;

export function registerIpcHandlers() {
  handle("devices:list", async (_e, platform) => ({
    devices: await adapterFor(platform).listDevices(),
  }));
  handle("devices:add", async (_e, platform, device) => ({
    message: await adapterFor(platform).addDevice(device),
  }));
  handle("devices:update", async (_e, platform, previous, next) =>
    adapterFor(platform).updateDevice(previous, next)
  );
  handle("devices:remove", async (_e, platform, device) =>
    adapterFor(platform).removeDevice(device)
  );
  handle("devices:test", async (_e, platform, device) =>
    adapterFor(platform).testConnection(device)
  );
  handle("devices:discover", async (_e, platform) => ({
    tvs: await discoverTvs(platform),
  }));
  handle("devices:info", async (_e, platform, device) => ({
    info: await adapterFor(platform).deviceInfo(device),
  }));
  handle("devices:uninstall-app", async (_e, platform, device, appId) => ({
    message: await adapterFor(platform).uninstallApp(device, appId),
  }));

  handleRaw("sdk:get-paths", () => store.getAll());
  handle("sdk:save-paths", async (_e, paths) => store.setAll(paths));
  handle("sdk:verify", async (_e, platform) => {
    const tools = await adapterFor(platform).verifySdk();
    const failed = tools.filter((tool) => !tool.ok);
    return {
      tools,
      success: failed.length === 0,
      message: failed.map((tool) => `${tool.tool}: ${tool.detail}`).join("\n"),
    };
  });

  handle("package:build", async (_e, platform, projectPath, profileName) => {
    const packagePath = await runCancellable(() =>
      adapterFor(platform).build(projectPath, profileName)
    );
    return { packagePath };
  });
  handle("package:deploy", async (event, platform, device, target, mode) => {
    stopAppConsole();
    endDebugSession();
    const reply = replyLog(event, "deploy-log");
    // A cancelled deploy may still report a step or two; they'd read as if it carried on.
    const log = (line: string) => {
      if (!currentOperation()?.cancelled) reply(line);
    };
    const outcome = await runCancellable(() =>
      adapterFor(platform).deploy(device, target, mode, log)
    ).catch((error) => {
      // Drop the port forwards or debug process it got as far as starting.
      if (error instanceof CancelledError) endDebugSession();
      throw error;
    });
    if (outcome.inspectorUrl) {
      await startAppConsole(outcome.inspectorUrl, platform, event.sender).catch(
        (error) => log(`App logs unavailable: ${getErrorMessage(error)}`)
      );
    }
    return outcome;
  });

  handle("app:action", async (_e, platform, device, target, action) => {
    // Restarting, stopping or removing the app ends its debug session.
    stopAppConsole();
    endDebugSession();
    return {
      message: await adapterFor(platform).appAction(device, target, action),
    };
  });

  handle("project-watch:start", async (event, target) => {
    stopProjectWatch();
    let stop: () => void;
    try {
      stop = watchProject(target, (changed) => {
        sendTo(event.sender, "project-watch:changed", changed);
      });
    } catch {
      throw new Error(`Can't watch ${target}: it no longer exists.`);
    }
    const onWindowClosed = () => stopProjectWatch();
    event.sender.once("destroyed", onWindowClosed);
    stopProjectWatch = () => {
      stop();
      event.sender.off("destroyed", onWindowClosed);
      stopProjectWatch = () => undefined;
    };
  });
  handle("project-watch:stop", async () => stopProjectWatch());

  handle("package:cancel", async () => {
    if (!cancelOperation()) throw new Error("Nothing to cancel.");
  });

  handle("inspector:open", async (_e, url, background) =>
    openInspectorForApp(url, background)
  );
  handle("app-console:stop", async () => stopAppConsole());
  handle("app-console:live-reload", async (_e, projectPath, changed) => {
    const outcome = await reloadAppLive(projectPath, changed);
    return outcome.reloaded
      ? { reloaded: true }
      : { reloaded: false, message: outcome.reason };
  });
  handle("remote:press", async (_e, key) => pressRemoteKey(key));
  handle("remote:screenshot", async () => {
    const png = await captureAppScreen();
    // Saved first, so a failing clipboard doesn't lose the screenshot.
    const dir = path.join(app.getPath("pictures"), "CTV Bridge");
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `screenshot-${fileStamp()}.png`);
    await fs.writeFile(file, png);
    await clipboard.write([
      new ClipboardItem({ "image/png": new Blob([new Uint8Array(png)]) }),
    ]);
    return { path: file };
  });

  handle("logs:copy", async (_e, text) => clipboard.writeText(text));
  handle("logs:save", async (event, text) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
      defaultPath: path.join(
        app.getPath("downloads"),
        `ctv-bridge-${fileStamp()}.log`
      ),
      filters: [{ name: "Log files", extensions: ["log", "txt"] }],
    };
    const { canceled, filePath } = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return { cancelled: true };
    await fs.writeFile(filePath, text);
    return { path: filePath };
  });

  handle("tizen:list-profiles", async () => ({
    profiles: await listTizenProfiles(),
  }));
  handle("tizen:delete-profile", async (_e, name) => deleteTizenProfile(name));

  // Electron 42+ opens dialogs in Downloads unless given a folder, so the
  // pickers start where the last pick was made instead.
  let lastPickedDir: string | undefined;
  const pickPath = async (options: Electron.OpenDialogOptions) => {
    const result = await dialog.showOpenDialog({
      ...options,
      defaultPath: lastPickedDir,
    });
    const picked = result.canceled ? undefined : result.filePaths[0];
    if (!picked) return null;
    lastPickedDir = path.dirname(picked);
    return picked;
  };
  handleRaw("dialog:select-directory", async () =>
    pickPath({ properties: ["openDirectory"] })
  );
  handleRaw("dialog:select-file", async (_e, extensions) =>
    pickPath({
      properties: ["openFile"],
      filters: extensions?.length ? [{ name: "Files", extensions }] : [],
    })
  );

  handleRaw("shell:open-external", (_e, url) => {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url);
  });
  handleRaw("shell:show-in-folder", (_e, target) =>
    shell.showItemInFolder(target)
  );
}
