import { describe, expect, it } from "vitest";
import { CANCELLED_MESSAGE } from "../../shared/ipc";
import { combineTvResults } from "./results";

const living = { name: "Living room", ip: "10.0.0.2" };
const bedroom = { name: "", ip: "10.0.0.3" };

describe("combineTvResults", () => {
  it("keeps a single TV's result as it is", () => {
    const result = {
      success: true,
      message: "Launched",
      inspectorUrl: "ws://x",
    };
    expect(combineTvResults([{ tv: living, result }], 1, "Deployment")).toBe(
      result
    );
  });

  it("gives a line per TV and fails if any TV failed", () => {
    expect(
      combineTvResults(
        [
          { tv: living, result: { success: true, message: "Launched" } },
          { tv: bedroom, result: { success: false } },
        ],
        2,
        "Deployment"
      )
    ).toEqual({
      success: false,
      message: "Living room: Launched\n10.0.0.3: Deployment failed",
    });
  });

  it("succeeds when every TV did", () => {
    expect(
      combineTvResults(
        [
          { tv: living, result: { success: true } },
          { tv: bedroom, result: { success: true } },
        ],
        2,
        "Restart"
      ).success
    ).toBe(true);
  });

  it("is cancelled when the TVs after a cancel were skipped", () => {
    expect(
      combineTvResults(
        [
          {
            tv: living,
            result: { success: false, message: CANCELLED_MESSAGE },
          },
        ],
        2,
        "Deployment"
      )
    ).toEqual({ success: false, message: CANCELLED_MESSAGE });
  });
});
