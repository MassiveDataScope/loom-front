import { describe, expect, it } from "vitest";
import { ApiError, type ClientErrorCode } from "../../../src/core";
import type { QueryExecution } from "../../../src/arrow";
import { DEFAULT_GRID_LABELS, ShownStatus, type GridStatusInput } from "../../../src/grid";
import { GRID_NOTICE_KINDS } from "../../../src/grid/shown-status";

const failedWith = (code: ClientErrorCode): QueryExecution => ({
  kind: "failed",
  generation: 1,
  error: ApiError.fromClientFailure(code, `failed with ${code}`),
});

describe("ShownStatus", () => {
  it("lets the buffer override the host: out of budget, or not the whole answer", () => {
    expect(ShownStatus.from({ kind: "complete", message: "m" }, "over_budget")).toMatchObject({
      kind: "over_budget",
      message: "m",
    });
    expect(ShownStatus.from({ kind: "complete" }, "incomplete").kind).toBe("incomplete");
    expect(ShownStatus.from({ kind: "failed" }, "incomplete").kind).toBe("failed");
    expect(ShownStatus.from({ kind: "complete" }, "complete").kind).toBe("complete");
  });

  it.each<[QueryExecution, GridStatusInput]>([
    [{ kind: "idle" }, { kind: "idle" }],
    [{ kind: "starting", generation: 1 }, { kind: "running" }],
    [{ kind: "streaming", generation: 1, queryId: "q" }, { kind: "running" }],
    [{ kind: "cancelling", generation: 1 }, { kind: "running" }],
    [{ kind: "cancelled", generation: 1 }, { kind: "cancelled" }],
    [
      { kind: "completed", generation: 1, queryId: "q", status: { state: "completed", rows: 1, isTruncated: false } },
      { kind: "complete" },
    ],
    [
      { kind: "completed", generation: 1, queryId: "q", status: { state: "completed", rows: 1, isTruncated: true } },
      { kind: "truncated" },
    ],
    [failedWith("stream_incomplete"), { kind: "incomplete", message: "failed with stream_incomplete" }],
    [failedWith("query_failed"), { kind: "failed", message: "failed with query_failed" }],
  ])("shows the controller state %j as %j", (execution, expected) => {
    expect(ShownStatus.fromExecution(execution)).toEqual(expected);
  });

  it("reads a notice only for the kinds that say the rows are not the whole answer", () => {
    for (const kind of GRID_NOTICE_KINDS)
      expect(ShownStatus.from({ kind }, "complete").noticeText(DEFAULT_GRID_LABELS)).not.toBeNull();
    for (const kind of ["idle", "running", "complete"] as const) {
      expect(ShownStatus.from({ kind }, "complete").noticeText(DEFAULT_GRID_LABELS)).toBeNull();
    }
  });

  it("calls an answer empty only when it finished whole with no rows", () => {
    expect(ShownStatus.from({ kind: "complete" }, "complete").isEmptyAnswer(0)).toBe(true);
    expect(ShownStatus.from({ kind: "complete" }, "complete").isEmptyAnswer(3)).toBe(false);
    expect(ShownStatus.from({ kind: "running" }, "open").isEmptyAnswer(0)).toBe(false);
  });
});

describe("ShownStatus.ofCompleteness", () => {
  it.each([
    ["idle", "idle"],
    ["open", "running"],
    ["complete", "complete"],
    ["incomplete", "incomplete"],
    ["over_budget", "over_budget"],
    ["failed", "failed"],
  ] as const)("reads a %s source as %s", (completeness, kind) => {
    expect(ShownStatus.ofCompleteness(completeness)).toEqual({ kind });
  });
});
