import { useEffect, useRef, useState } from "react";
import {
  Bug,
  FolderOpen,
  Hammer,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { STATUS_DOT, type ConnectionStatus } from "@/components/devices/status";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PathInput } from "@/components/shared/PathInput";
import { PLATFORMS } from "@/lib/platforms";
import { combineTvResults, resultMessage } from "@/lib/results";
import { addRecentProject, tvName, type Workflow } from "@/lib/workflow";
import type { AppAction, DeployMode, Device, Platform } from "@/types";
import { addLog, cn, isMac } from "@/utils";
import { CANCELLED_MESSAGE, type DeployResult } from "../../../shared/ipc";
import { OperationStatus } from "./OperationStatus";
import { OutcomeBanner, type Outcome } from "./OutcomeBanner";
import { RecentProjects } from "./RecentProjects";
import { TizenSigning } from "./TizenSigning";

interface ProjectPanelProps {
  platform: Platform;
  workflow: Workflow;
  updateWorkflow: (patch: Partial<Workflow>) => void;
  status?: ConnectionStatus;
  onRetryConnection: () => void;
  onCancelConnection: () => void;
  knownDuids: string[];
}

type Busy = "build" | DeployMode | AppAction | null;

const APP_ACTIONS: {
  action: AppAction;
  label: string;
  progress: string;
  icon: typeof RotateCcw;
}[] = [
  {
    action: "restart",
    label: "Restart",
    progress: "Restarting",
    icon: RotateCcw,
  },
  { action: "stop", label: "Stop", progress: "Stopping", icon: Square },
  {
    action: "uninstall",
    label: "Uninstall",
    progress: "Uninstalling",
    icon: Trash2,
  },
];

/** Not ⌘R: the default window menu uses it to reload the app. */
const SHORTCUTS = {
  run: isMac ? "⌘↩" : "Ctrl+Enter",
  debug: isMac ? "⇧⌘↩" : "Ctrl+Shift+Enter",
  build: isMac ? "⌘B" : "Ctrl+B",
};

/** The action a key press asks for, if it is one of the shortcuts. */
const shortcutAction = (
  event: KeyboardEvent
): "build" | DeployMode | undefined => {
  if (!(isMac ? event.metaKey : event.ctrlKey) || event.altKey) return;
  if (event.key === "Enter") return event.shiftKey ? "debug" : "run";
  if (event.key.toLowerCase() === "b" && !event.shiftKey) return "build";
};

const baseName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** e.g. "index.html", or "index.html and 3 more". */
const describeChanges = (changed: string[]) =>
  changed.length > 1
    ? `${changed[0]} and ${changed.length - 1} more`
    : (changed[0] ?? "Project");

/** Logs a TV's result. */
const logResult = (result: DeployResult, what: string, tv?: Device) => {
  const prefix = tv ? `${tvName(tv)}: ` : "";
  const message = resultMessage(result, what);
  if (result.success) addLog("step", prefix + message);
  else if (message === CANCELLED_MESSAGE) addLog("info", `${what} cancelled`);
  else addLog("error", `${prefix}${what} failed: ${message}`);
};

export const ProjectPanel = ({
  platform,
  workflow,
  updateWorkflow,
  status,
  onRetryConnection,
  onCancelConnection,
  knownDuids,
}: ProjectPanelProps) => {
  const info = PLATFORMS[platform];
  const {
    device,
    extraDevices = [],
    projectPath,
    packagePath,
    recentProjects,
    profileName,
  } = workflow;
  /** The TVs Run and the app actions act on. */
  const targets = device ? [device, ...extraDevices] : [];
  const several = targets.length > 1;
  // Android installs a finished APK, so it has no app to point at a dev server.
  const devServerUrl = info.projectIsFile
    ? undefined
    : workflow.devServerUrl?.trim() || undefined;
  const [busy, setBusy] = useState<Busy>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [autoRedeploy, setAutoRedeploy] = useState(false);
  /** Set synchronously, so a change arriving before the re-render doesn't start a second run. */
  const running = useRef(false);
  /** Files changed during a run, redeployed once it ends. */
  const queuedChanges = useRef<string[]>([]);
  /** Auto-redeploy repeats the last Run or Debug. */
  const lastDeployMode = useRef<DeployMode>("run");

  const setProjectPath = (path: string) => {
    if (path === projectPath) return;
    updateWorkflow({ projectPath: path, packagePath: undefined });
    setOutcome(null);
  };

  const missing = !projectPath
    ? info.projectIsFile
      ? "Choose an APK."
      : "Choose a project folder."
    : platform === "tizen" && !profileName
      ? "Choose a signing profile."
      : null;

  const build = async (): Promise<string | undefined> => {
    addLog(
      "info",
      devServerUrl
        ? `Building an app that opens ${devServerUrl}…`
        : `${info.projectIsFile ? "Checking" : "Building"} ${projectPath}…`
    );
    const result = await window.electron.build(
      platform,
      projectPath,
      profileName,
      devServerUrl
    );
    if (!result.success || !result.packagePath) {
      setOutcome({
        success: false,
        message: result.message ?? "Build failed",
        at: new Date(),
      });
      if (result.message === CANCELLED_MESSAGE)
        addLog("info", "Build cancelled");
      else addLog("error", `Build failed: ${result.message}`);
      return undefined;
    }
    updateWorkflow({
      packagePath: result.packagePath,
      recentProjects: addRecentProject(recentProjects, projectPath),
    });
    addLog("step", `${baseName(result.packagePath)} ready`);
    return result.packagePath;
  };

  const openInspector = async (url: string, background = false) => {
    const result = await window.electron.openInspector(url, background);
    if (!result.success) {
      addLog("error", `Couldn't open DevTools: ${result.message}`);
    }
  };

  /** Acts on each TV in turn, logging each result, and stops at a cancel. */
  const onEachTv = async (
    tvs: Device[],
    what: string,
    act: (tv: Device) => Promise<DeployResult>
  ): Promise<DeployResult> => {
    const results: { tv: Device; result: DeployResult }[] = [];
    for (const tv of tvs) {
      const result = await act(tv);
      logResult(result, what, tvs.length > 1 ? tv : undefined);
      results.push({ tv, result });
      if (result.message === CANCELLED_MESSAGE) break;
    }
    return combineTvResults(results, tvs.length, what);
  };

  /** `auto`: started by a file change, so DevTools is only reconnected if open, not focused. */
  const run = async (action: "build" | DeployMode, auto = false) => {
    running.current = true;
    if (action !== "build") lastDeployMode.current = action;
    setBusy(action);
    try {
      const built = await build();
      if (!built) return;
      if (action === "build") {
        setOutcome({
          success: true,
          message: `Built ${baseName(built)}`,
          at: new Date(),
        });
        return;
      }
      // DevTools, the app console and live reload follow one app, so Debug stays on one TV.
      const tvs = action === "debug" ? [device!] : targets;
      const result = await onEachTv(tvs, "Deployment", (tv) => {
        addLog("info", `Deploying to ${tvName(tv)} (${action})…`);
        return window.electron.deploy(
          platform,
          tv,
          { projectPath, packagePath: built },
          action
        );
      });
      const { inspectorUrl } = result;
      setOutcome({
        success: result.success,
        message: resultMessage(result, "Deployment"),
        at: new Date(),
        inspectorUrl,
      });
      if (inspectorUrl) await openInspector(inspectorUrl, auto);
    } finally {
      finishRun();
    }
  };

  /** Ends a run, then applies files changed meanwhile if Auto-redeploy is on. */
  const finishRun = () => {
    running.current = false;
    setBusy(null);
    applyQueuedChanges();
  };

  const [confirmUninstall, setConfirmUninstall] = useState(false);

  /** Restarts, stops or uninstalls the installed app, without building. */
  const runAppAction = async (action: AppAction) => {
    const { label, progress } = APP_ACTIONS.find((a) => a.action === action)!;
    running.current = true;
    setBusy(action);
    try {
      const result = await onEachTv(targets, label, (tv) => {
        addLog("info", `${progress} the app on ${tvName(tv)}…`);
        return window.electron.appAction(
          platform,
          tv,
          { projectPath, packagePath },
          action
        );
      });
      setOutcome({
        success: result.success,
        message: resultMessage(result, label),
        at: new Date(),
      });
    } finally {
      finishRun();
    }
  };

  /** Applies files changed during the last run or reload, if Auto-redeploy queued any. */
  const applyQueuedChanges = () => {
    const queued = queuedChanges.current;
    if (queued.length === 0) return;
    queuedChanges.current = [];
    // After the re-render, so the redeploy sees the current project and TV.
    setTimeout(() => onProjectChange.current(queued));
  };

  /** In Debug, reloads the app with the project's files; redeploys when the TV or change needs it. */
  const reloadOrRedeploy = async (changed: string[], what: string) => {
    running.current = true;
    const result = await window.electron.appConsole.liveReload(
      projectPath,
      changed
    );
    running.current = false;
    if (result.success && result.reloaded) {
      addLog("step", `${what} changed. Reloaded the app live`);
      applyQueuedChanges();
      return;
    }
    addLog(
      "info",
      `${what} changed. ${result.message ?? "Live reload isn't available"}, so redeploying…`
    );
    void run("debug", true);
  };

  const canDeploy = !missing && !!device && status?.state !== "checking";
  // Acting on the installed app needs its ID from the project, not a signing profile.
  const canActOnApp = !!projectPath && !!device && status?.state !== "checking";

  const onProjectChange = useRef<(changed: string[]) => void>(() => {});
  onProjectChange.current = (changed) => {
    const what = describeChanges(changed);
    if (running.current) {
      queuedChanges.current = [
        ...new Set([...queuedChanges.current, ...changed]),
      ];
      return;
    }
    if (!canDeploy) {
      addLog(
        "warning",
        `${what} changed, but can't redeploy: ${missing ?? (device ? "the TV is still connecting." : "select a TV.")}`
      );
      return;
    }
    if (lastDeployMode.current === "debug" && !info.projectIsFile) {
      void reloadOrRedeploy(changed, what);
      return;
    }
    addLog("info", `${what} changed. Redeploying…`);
    void run(lastDeployMode.current, true);
  };

  useEffect(() => {
    if (!autoRedeploy || !projectPath) return;
    const { projectWatch } = window.electron;
    const off = projectWatch.onChange((changed) =>
      onProjectChange.current(changed)
    );
    void projectWatch.start(projectPath).then((result) => {
      if (result.success) return;
      addLog("error", `Auto-redeploy stopped: ${result.message}`);
      setAutoRedeploy(false);
    });
    return () => {
      off();
      void projectWatch.stop();
      // Changes seen during a deploy no longer count once watching stops.
      queuedChanges.current = [];
    };
  }, [autoRedeploy, projectPath]);

  const onShortcut = useRef<(event: KeyboardEvent) => void>(() => {});
  onShortcut.current = (event) => {
    const action = shortcutAction(event);
    if (!action) return;
    event.preventDefault();
    // Not behind an open dialog, and only when the button could be pressed.
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    const allowed =
      action === "build"
        ? !missing && !info.projectIsFile
        : canDeploy && !(action === "debug" && several);
    if (!busy && allowed) void run(action);
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onShortcut.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <section className="space-y-5 p-5">
      <div className="space-y-1.5">
        <Label htmlFor="project-path">
          {info.projectIsFile ? "APK file" : "Project folder"}
        </Label>
        <PathInput
          id="project-path"
          value={projectPath}
          onChange={setProjectPath}
          placeholder={info.projectHint}
          directory={!info.projectIsFile}
          extensions={info.projectIsFile ? ["apk"] : undefined}
          disabled={!!busy}
        />
        <RecentProjects
          projects={recentProjects}
          current={projectPath}
          disabled={!!busy}
          onPick={setProjectPath}
          onForget={(path) =>
            updateWorkflow({
              recentProjects: recentProjects.filter((p) => p !== path),
            })
          }
        />
      </div>

      {!info.projectIsFile && (
        <div className="space-y-1.5">
          <Label htmlFor="dev-server-url">Dev server URL (optional)</Label>
          <Input
            id="dev-server-url"
            value={workflow.devServerUrl ?? ""}
            onChange={(event) => {
              updateWorkflow({
                devServerUrl: event.target.value,
                packagePath: undefined,
              });
              // The dev server's hot reload replaces it.
              if (event.target.value.trim()) setAutoRedeploy(false);
            }}
            placeholder="http://192.168.1.20:5173"
            disabled={!!busy}
          />
          <p className="text-xs text-muted-foreground">
            {devServerUrl ? (
              <>
                Run and Debug install a small app that opens this URL, so your
                dev server&apos;s hot reload updates the TV. Start the server
                with <code className="whitespace-nowrap">--host</code> so the TV
                can reach it.
              </>
            ) : (
              "Leave empty to build and install the project folder."
            )}
          </p>
        </div>
      )}

      {platform === "tizen" && (
        <TizenSigning
          profileName={profileName}
          onChange={(name) =>
            updateWorkflow({ profileName: name, packagePath: undefined })
          }
          knownDuids={knownDuids}
          disabled={!!busy}
        />
      )}

      <div className="space-y-3 border-t pt-5">
        <p className="flex items-center gap-2 text-sm">
          <span
            className={cn(
              "h-2 w-2 shrink-0 rounded-full",
              status ? STATUS_DOT[status.state] : "bg-muted-foreground/30"
            )}
          />
          {device ? (
            <>
              <span className="font-medium">{tvName(device)}</span>
              {several && (
                <span className="shrink-0 text-muted-foreground">
                  + {extraDevices.length} more
                </span>
              )}
              <span
                className={cn(
                  "truncate",
                  status?.state === "failed"
                    ? "text-red-600 dark:text-red-400"
                    : "text-muted-foreground"
                )}
                title={status?.state === "failed" ? status.message : undefined}
              >
                {status?.state === "checking"
                  ? "Connecting…"
                  : status?.state === "failed"
                    ? status.message
                    : status?.state === "connected"
                      ? `Connected · ${device.ip}`
                      : device.ip}
              </span>
              {status?.state === "checking" ? (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={onCancelConnection}
                >
                  Cancel
                </Button>
              ) : (
                status?.state === "failed" && (
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto shrink-0 p-0"
                    onClick={onRetryConnection}
                    disabled={!!busy}
                  >
                    Retry
                  </Button>
                )
              )}
            </>
          ) : (
            <span className="text-muted-foreground">
              Select a TV on the left, or add one.
            </span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="lg"
            onClick={() => run("run")}
            title={`${
              info.projectIsFile
                ? "Install the APK and launch it"
                : `Build the ${info.packageLabel}, install it and launch it`
            } (${SHORTCUTS.run})`}
            disabled={!!busy || !canDeploy}
          >
            {busy === "run" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {several ? `Run on ${targets.length} TVs` : "Run"}
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={() => run("debug")}
            disabled={!!busy || !canDeploy || several}
            title={
              several
                ? "Debug works on one TV at a time: click a single TV"
                : `${
                    info.projectIsFile
                      ? "Like Run, then opens DevTools for the app's WebView"
                      : "Like Run, then opens DevTools for the app"
                  } (${SHORTCUTS.debug})`
            }
          >
            {busy === "debug" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Bug className="h-4 w-4" />
            )}
            Debug
          </Button>
          {!info.projectIsFile && (
            <Button
              size="lg"
              variant="ghost"
              onClick={() => run("build")}
              disabled={!!busy || !!missing}
              title={`Only create the ${info.packageLabel} (${SHORTCUTS.build})`}
            >
              {busy === "build" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Hammer className="h-4 w-4" />
              )}
              Build only
            </Button>
          )}
          <Button
            size="lg"
            variant={autoRedeploy ? "secondary" : "ghost"}
            onClick={() => setAutoRedeploy((on) => !on)}
            disabled={!projectPath || !!devServerUrl}
            aria-pressed={autoRedeploy}
            title={
              devServerUrl
                ? "Not needed with a dev server URL: its hot reload updates the TV"
                : `Redeploy with Run or Debug, whichever you used last, when the ${info.projectIsFile ? "APK" : "project"} changes${info.projectIsFile ? "" : ". After Debug, the app is reloaded live where the TV allows it"}`
            }
          >
            <RefreshCw className="h-4 w-4" />
            Auto-redeploy
          </Button>
        </div>
        {/* Restart, Stop and Uninstall are quick and can't be cancelled. */}
        {(busy === "build" || busy === "run" || busy === "debug") && (
          <OperationStatus
            label={`${info.projectIsFile ? "Checking" : "Building"} ${baseName(projectPath)}…`}
          />
        )}
        {autoRedeploy && (
          <p className="text-xs text-muted-foreground">
            Watching {baseName(projectPath)}.{" "}
            {lastDeployMode.current === "debug" && !info.projectIsFile
              ? "Changes reload the app live where the TV allows it, otherwise redeploy with Debug."
              : `Changes redeploy with ${lastDeployMode.current === "debug" ? "Debug" : "Run"}.`}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-xs text-muted-foreground">
            Installed app
          </span>
          {APP_ACTIONS.map(({ action, label, icon: Icon }) => (
            <Button
              key={action}
              size="sm"
              variant="ghost"
              className="h-7"
              onClick={() =>
                action === "uninstall"
                  ? setConfirmUninstall(true)
                  : runAppAction(action)
              }
              disabled={!!busy || !canActOnApp}
              title={`${label} the app on ${several ? "each selected TV" : "the TV"}, without building or installing`}
            >
              {busy === action ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Icon className="h-3.5 w-3.5" />
              )}
              {label}
            </Button>
          ))}
        </div>

        {missing && <p className="text-xs text-muted-foreground">{missing}</p>}
        {outcome ? (
          <OutcomeBanner
            outcome={outcome}
            stale={!!busy}
            onOpenDevTools={(url) => openInspector(url)}
          />
        ) : (
          packagePath && (
            <button
              type="button"
              onClick={() => window.electron.showInFolder(packagePath)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              title={packagePath}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Last package: {baseName(packagePath)}
            </button>
          )
        )}
      </div>

      <ConfirmDialog
        open={confirmUninstall}
        title="Uninstall the app?"
        description={`The app will be removed from ${targets.map(tvName).join(", ") || "the TV"}, with its data. Run installs it again.`}
        confirmLabel="Uninstall"
        onConfirm={() => {
          setConfirmUninstall(false);
          void runAppAction("uninstall");
        }}
        onCancel={() => setConfirmUninstall(false)}
      />
    </section>
  );
};
