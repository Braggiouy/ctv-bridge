import { AsyncLocalStorage } from "node:async_hooks";
import type { ChildProcess } from "node:child_process";

import { CANCELLED_MESSAGE } from "../../shared/ipc";
import { killTree } from "./kill-tree";

export class CancelledError extends Error {
  constructor() {
    super(CANCELLED_MESSAGE);
  }
}

/** A build or deploy the user can cancel. */
interface Operation {
  cancelled: boolean;
  processes: Set<ChildProcess>;
  cancel(): void;
}

// Follows the operation through its awaits, so CLI calls know which one they belong to.
const storage = new AsyncLocalStorage<Operation>();
let running: Operation | null = null;

/** The operation the caller is part of, if any. */
export const currentOperation = () => storage.getStore();

/**
 * Runs `work` so that cancelOperation() can stop it: its CLI processes are
 * killed, later CLI calls in it are refused, and this rejects with
 * CancelledError at once rather than when the work notices.
 */
export async function runCancellable<T>(work: () => Promise<T>): Promise<T> {
  let reject!: (error: Error) => void;
  const cancelled = new Promise<never>((_, onReject) => (reject = onReject));
  const operation: Operation = {
    cancelled: false,
    processes: new Set(),
    cancel: () => reject(new CancelledError()),
  };
  running = operation;
  try {
    const result = storage.run(operation, work);
    // Once cancelled, the work fails on its own; that failure isn't news.
    result.catch(() => undefined);
    return await Promise.race([result, cancelled]);
  } finally {
    if (running === operation) running = null;
  }
}

/** Cancels the running build or deploy; false if there's none. */
export function cancelOperation(): boolean {
  const operation = running;
  if (!operation || operation.cancelled) return false;
  operation.cancelled = true;
  operation.processes.forEach(killTree);
  operation.cancel();
  return true;
}

/** Records a process of the current operation, so cancelling kills it. */
export function trackInOperation(proc: ChildProcess): void {
  const operation = currentOperation();
  if (!operation) return;
  operation.processes.add(proc);
  proc.once("close", () => operation.processes.delete(proc));
}
