import fs from "node:fs/promises";
import path from "node:path";

export const WRAPPER_PAGE = "index.html";

/** Throws unless `url` is an http(s) address the TV can open. */
export function assertDevServerUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`"${url}" isn't a valid URL.`);
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    throw new Error("The dev server URL must start with http:// or https://.");
  }
  if (/^(localhost|127\.|\[::1\])/.test(parsed.host)) {
    throw new Error(
      "The TV can't reach localhost: use this computer's network address, e.g. http://192.168.1.20:5173."
    );
  }
}

/** A page that opens the dev server, so the TV runs the app from this computer. */
export const redirectPage = (url: string) =>
  `<!DOCTYPE html>\n<meta charset="utf-8">\n<script>location.replace(${JSON.stringify(url)});</script>\n`;

const INTERNET_PRIVILEGE = "http://tizen.org/privilege/internet";

/**
 * The project's config.xml pointed at the redirect page and allowed to load any
 * origin. Its CSP and navigation list are dropped, since they'd block the dev server.
 */
export function tizenWrapperConfig(configXml: string): string {
  let xml = configXml
    .replace(
      /<tizen:content-security-policy[\s\S]*?(<\/tizen:content-security-policy>|\/>)/g,
      ""
    )
    .replace(
      /<tizen:allow-navigation[\s\S]*?(<\/tizen:allow-navigation>|\/>)/g,
      ""
    );
  const additions: string[] = [];
  if (/<content\b[^>]*\bsrc=/.test(xml)) {
    xml = xml.replace(
      /(<content\b[^>]*\bsrc=)(["'])[^"']*\2/,
      `$1"${WRAPPER_PAGE}"`
    );
  } else {
    additions.push(`<content src="${WRAPPER_PAGE}"/>`);
  }
  if (!/<access\b[^>]*\borigin=["']\*["']/.test(xml)) {
    additions.push(`<access origin="*" subdomains="true"/>`);
  }
  if (!xml.includes(INTERNET_PRIVILEGE)) {
    additions.push(`<tizen:privilege name="${INTERNET_PRIVILEGE}"/>`);
  }
  return additions.length
    ? xml.replace(/<\/widget>/, `${additions.join("\n")}\n</widget>`)
    : xml;
}

/** Files config.xml refers to that packaging needs: its icons. */
export const tizenWrapperAssets = (configXml: string) =>
  [...configXml.matchAll(/<icon\b[^>]*\bsrc=["']([^"']+)["']/g)].map(
    (m) => m[1]
  );

const WEBOS_ASSET_KEYS = ["icon", "largeIcon", "bgImage", "splashBackground"];

/** The project's appinfo.json pointed at the redirect page. */
export function webosWrapperAppInfo(appInfoJson: string): string {
  return JSON.stringify(
    { ...JSON.parse(appInfoJson), main: WRAPPER_PAGE },
    null,
    2
  );
}

/** Files appinfo.json refers to that packaging needs: its icons and images. */
export function webosWrapperAssets(appInfoJson: string): string[] {
  const appInfo = JSON.parse(appInfoJson);
  return WEBOS_ASSET_KEYS.map((key) => appInfo[key]).filter(
    (value): value is string => typeof value === "string"
  );
}

/**
 * Writes the wrapper app into `targetDir`: the edited config, the redirect page,
 * and the config's assets copied from the project (inside it only).
 */
export async function writeWrapper(
  projectPath: string,
  targetDir: string,
  configFile: string,
  config: string,
  assets: string[],
  url: string
): Promise<void> {
  await fs.writeFile(path.join(targetDir, configFile), config);
  await fs.writeFile(path.join(targetDir, WRAPPER_PAGE), redirectPage(url));
  for (const asset of assets) {
    const source = path.resolve(projectPath, asset);
    if (path.relative(projectPath, source).startsWith("..")) continue;
    const target = path.join(targetDir, path.relative(projectPath, source));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(source, target).catch(() => undefined);
  }
}
