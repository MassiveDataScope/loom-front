import { describe, expect, it } from "vitest";
import { Violation } from "../../../src/core/violation";

describe("Violation.listFrom", () => {
  it("keeps the entries with a field and a message", () => {
    const violations = Violation.listFrom([
      { field: "sql", message: "too long" },
      { bogus: 1 },
      { field: "", message: "empty field" },
      { field: "limit" },
      "text",
      null,
    ]);

    expect(violations).toEqual([new Violation("sql", "too long")]);
    expect(violations[0]).toMatchObject({ field: "sql", message: "too long" });
  });

  it.each([undefined, null, "violations", { field: "x", message: "y" }])("answers no violations for %j", (value) => {
    expect(Violation.listFrom(value)).toEqual([]);
  });
});
