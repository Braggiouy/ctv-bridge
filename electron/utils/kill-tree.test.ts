import { execFileSync, spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { killTree } from "./kill-tree";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const running = (marker: string) =>
  execFileSync("ps", ["-A", "-o", "command="], { encoding: "utf8" })
    .split("\n")
    .some((line) => line.includes(marker) && !line.includes("ps -A"));

describe.skipIf(process.platform === "win32")("killTree", () => {
  it("also kills what a detached process started and left behind", async () => {
    // Like ares-inspect: the wrapper's child is reparented once its parent exits.
    const orphan = "41.517";
    const wrapper = "41.623";
    const proc = spawn("sh", ["-c", `(sleep ${orphan} &); sleep ${wrapper}`], {
      detached: true,
      stdio: "ignore",
    });
    await wait(300);
    expect(running(orphan)).toBe(true);

    killTree(proc);
    await wait(300);
    expect(running(orphan)).toBe(false);
    expect(running(wrapper)).toBe(false);
  });
});
