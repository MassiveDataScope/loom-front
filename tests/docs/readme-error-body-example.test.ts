import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Violation } from "../../src/core";
import { Documentation } from "../support/documentation";
import { refusal } from "./readme-error-body-example";

describe("the documented error body", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-error-body-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-error-body-example.ts"), "utf8"),
    );
  });

  it("reads as the guide says", () => {
    expect(refusal).toMatchObject({
      status: 422,
      code: "validation_failed",
      message: "The part was not saved",
      traceId: "4bf92f3577b34da6",
      entity: "part",
      entityId: 7,
      isCommitted: false,
      isRetryable: false,
      reason: undefined,
      missing: undefined,
    });
    expect(refusal.violations).toEqual([new Violation("name", "Too long")]);
    expect(refusal.fields).toEqual({ query_id: "q-1" });
  });
});
