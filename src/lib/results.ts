import type { Device } from "@/types";
import { CANCELLED_MESSAGE, type DeployResult } from "../../shared/ipc";
import { tvName } from "./workflow";

/** A result's message, or a stand-in; `what` names the step, e.g. "Deployment". */
export const resultMessage = (result: DeployResult, what: string) =>
  result.message ?? (result.success ? "Done" : `${what} failed`);

/**
 * One result for a step run on `total` TVs in turn: a single TV's result as is,
 * otherwise a line per TV, or cancelled if the TVs after a cancel were skipped.
 */
export function combineTvResults(
  results: { tv: Device; result: DeployResult }[],
  total: number,
  what: string
): DeployResult {
  if (total === 1 && results.length === 1) return results[0].result;
  if (results.length < total) {
    return { success: false, message: CANCELLED_MESSAGE };
  }
  return {
    success: results.every(({ result }) => result.success),
    message: results
      .map(({ tv, result }) => `${tvName(tv)}: ${resultMessage(result, what)}`)
      .join("\n"),
  };
}
