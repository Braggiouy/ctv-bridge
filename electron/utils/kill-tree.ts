import { execFile, execFileSync, type ChildProcess } from "node:child_process";

/** pid → child pids, from `ps` output ("pid ppid" per line). */
export function childrenByParent(psOutput: string): Map<number, number[]> {
  const children = new Map<number, number[]>();
  for (const line of psOutput.split("\n")) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (!pid || ppid === undefined || Number.isNaN(ppid)) continue;
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  return children;
}

function descendantsFirst(pid: number): number[] {
  let children = new Map<number, number[]>();
  try {
    children = childrenByParent(
      execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" })
    );
  } catch {
    // Kill at least the process itself.
  }
  const tree: number[] = [];
  const collect = (id: number) => {
    tree.push(id);
    children.get(id)?.forEach(collect);
  };
  collect(pid);
  return tree.reverse();
}

const signal = (pid: number) => {
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Already gone, or (for a group) not a group leader.
  }
};

/**
 * Kills a process with everything it started. SDK tools are wrapper scripts
 * that start the real work in child processes (tizen → java → sdb). The
 * process group also reaches children that outlived their parent, for
 * processes spawned detached (see spawnCli). Signalling the pids directly
 * keeps Node from reporting a timeout (error.killed stays false), so no
 * timeout recovery kicks in.
 */
export function killTree(proc: ChildProcess): void {
  const pid = proc.pid;
  if (!pid || proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === "win32") {
    execFile("taskkill", ["/pid", String(pid), "/T", "/F"]);
    return;
  }
  signal(-pid);
  descendantsFirst(pid).forEach(signal);
}
