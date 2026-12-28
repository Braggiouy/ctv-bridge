import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertDevServerUrl,
  redirectPage,
  tizenWrapperAssets,
  tizenWrapperConfig,
  webosWrapperAppInfo,
  webosWrapperAssets,
  writeWrapper,
} from "./dev-server";

const CONFIG = `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="http://example.com/app" version="1.0.0">
    <tizen:application id="AbCdEf1234.App" package="AbCdEf1234" required_version="6.0"/>
    <content src="dist/index.html"/>
    <icon src="images/icon.png"/>
    <tizen:content-security-policy>default-src 'self'</tizen:content-security-policy>
    <tizen:allow-navigation>example.com</tizen:allow-navigation>
</widget>`;

describe("assertDevServerUrl", () => {
  it("accepts a network address", () => {
    expect(() => assertDevServerUrl("http://192.168.1.20:5173")).not.toThrow();
  });

  it("refuses other schemes, localhost and non-URLs", () => {
    expect(() => assertDevServerUrl("file:///tmp/index.html")).toThrow(/http/);
    expect(() => assertDevServerUrl("http://localhost:5173")).toThrow(
      /localhost/
    );
    expect(() => assertDevServerUrl("192.168.1.20:5173")).toThrow();
  });
});

describe("redirectPage", () => {
  it("quotes the URL as a script string", () => {
    expect(redirectPage('http://a/"</script>')).toContain(
      'location.replace("http://a/\\"</script>")'
    );
  });
});

describe("Tizen wrapper", () => {
  it("points content at the redirect page and drops CSP and navigation limits", () => {
    const xml = tizenWrapperConfig(CONFIG);
    expect(xml).toContain('<content src="index.html"/>');
    expect(xml).not.toContain("content-security-policy");
    expect(xml).not.toContain("allow-navigation");
    expect(xml).toContain('<access origin="*" subdomains="true"/>');
    expect(xml).toContain("http://tizen.org/privilege/internet");
    expect(xml).toContain('id="AbCdEf1234.App"');
  });

  it("adds content when the config has none, and keeps existing access and privilege", () => {
    const xml = tizenWrapperConfig(
      `<widget><access origin="*"/><tizen:privilege name="http://tizen.org/privilege/internet"/></widget>`
    );
    expect(xml).toContain('<content src="index.html"/>');
    expect(xml.match(/<access/g)).toHaveLength(1);
    expect(xml.match(/privilege\/internet/g)).toHaveLength(1);
  });

  it("lists the icons to copy", () => {
    expect(tizenWrapperAssets(CONFIG)).toEqual(["images/icon.png"]);
  });
});

describe("webOS wrapper", () => {
  const appInfo = JSON.stringify({
    id: "com.example.app",
    main: "dist/index.html",
    icon: "icon.png",
    largeIcon: "img/large.png",
  });

  it("points main at the redirect page and keeps the rest", () => {
    expect(JSON.parse(webosWrapperAppInfo(appInfo))).toEqual({
      id: "com.example.app",
      main: "index.html",
      icon: "icon.png",
      largeIcon: "img/large.png",
    });
  });

  it("lists the images to copy", () => {
    expect(webosWrapperAssets(appInfo)).toEqual(["icon.png", "img/large.png"]);
  });
});

describe("writeWrapper", () => {
  it("writes the config and page and copies assets from inside the project only", async () => {
    const project = await fs.mkdtemp(path.join(os.tmpdir(), "ctv-project-"));
    const target = await fs.mkdtemp(path.join(os.tmpdir(), "ctv-wrapper-"));
    await fs.mkdir(path.join(project, "images"));
    await fs.writeFile(path.join(project, "images", "icon.png"), "png");

    await writeWrapper(
      project,
      target,
      "config.xml",
      "<widget/>",
      ["images/icon.png", "../outside.png", "missing.png"],
      "http://192.168.1.20:5173"
    );

    expect((await fs.readdir(target)).sort()).toEqual([
      "config.xml",
      "images",
      "index.html",
    ]);
    expect(
      await fs.readFile(path.join(target, "images", "icon.png"), "utf8")
    ).toBe("png");
    await fs.rm(project, { recursive: true, force: true });
    await fs.rm(target, { recursive: true, force: true });
  });
});
