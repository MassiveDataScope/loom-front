import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { JsonTable, type JsonColumnType, type JsonRow } from "../../../src/data";

/** An open table with one column named `value`. */
function tableOf(type: JsonColumnType, isNullable = true): JsonTable {
  const table = new JsonTable({ columns: [{ name: "value", type, isNullable }] });
  table.open();
  return table;
}

/** What `table` throws when it is given `rows`. */
function rejectionOf(table: JsonTable, rows: readonly JsonRow[]): ApiError {
  try {
    table.append(rows);
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("the rows were accepted");
}

describe("JsonTable values", () => {
  it.each<[JsonColumnType, unknown, string, number | null]>([
    ["int64", 42, "42", 42],
    ["int64", "9223372036854775807", "9223372036854775807", 2 ** 63],
    ["int64", "-9223372036854775808", "-9223372036854775808", -(2 ** 63)],
    ["float64", -0.5, "-0.5", -0.5],
    ["float64", "Infinity", "Infinity", null],
    ["decimal", "0.10", "0.10", 0.1],
    ["decimal", "12345678901234567890.123456789", "12345678901234567890.123456789", Number("12345678901234567890")],
    ["utf8", "", "", null],
    ["bool", false, "false", null],
    ["timestamp", "2026-07-01T12:00:00+02:00", "2026-07-01T10:00:00Z", 1782900000000],
    ["timestamp", "2026-07-01T10:00:00.123456789Z", "2026-07-01T10:00:00.123456789Z", 1782900000123],
    ["date", "2028-02-29", "2028-02-29", 1835395200000],
    ["json", { a: [1, null] }, '{"a":[1,null]}', null],
  ])("reads a %s %j as %s", (type, value, text, number) => {
    const table = tableOf(type);
    table.append([{ value }]);
    expect(table.cell(0, 0).fullText()).toBe(text);
    expect(table.numberAt(0, 0)).toBe(number);
  });

  it("shows a value in the reader's language and keeps its exact text", () => {
    const table = new JsonTable({
      columns: [
        { name: "amount", type: "decimal" },
        { name: "at", type: "timestamp" },
      ],
      locale: "es-ES",
      timeZone: "Europe/Madrid",
    });
    table.open();
    table.append([{ amount: "1234.50", at: "2026-07-01T10:00:00Z" }]);
    expect([table.cell(0, 0).text, table.cell(0, 1).text]).toEqual(["1234,50", "1 jul 2026, 12:00:00"]);
    expect(table.cell(0, 0).fullText()).toBe("1234.50");
  });

  it("names an invalid locale or time zone on construction", () => {
    expect(() => new JsonTable({ columns: [], locale: "not a locale" })).toThrow(/Invalid locale/);
    expect(() => new JsonTable({ columns: [], timeZone: "Nowhere/City" })).toThrow(/Invalid time zone/);
  });

  it("shortens a long text and gives it whole on demand", () => {
    const table = tableOf("utf8");
    table.append([{ value: "x".repeat(1000) }]);
    const cell = table.cell(0, 0);
    expect(cell.isTruncated).toBe(true);
    expect(cell.text.length).toBeLessThan(300);
    expect(cell.fullText()).toHaveLength(1000);
  });

  it("keeps a nested value as it was when it arrived", () => {
    const table = tableOf("json");
    const value = { count: 1 };
    table.append([{ value }]);
    value.count = 2;
    expect(table.cell(0, 0).fullText()).toBe('{"count":1}');
  });
});

describe("JsonTable rejects a value that does not fit its column", () => {
  it.each<[JsonColumnType, unknown]>([
    ["int64", 1.5],
    // JSON.parse has already changed an integer this large: only its text is trustworthy.
    ["int64", 9007199254740992],
    ["int64", "9223372036854775808"],
    ["int64", "0x10"],
    ["int64", ""],
    ["float64", "1.5"],
    ["float64", true],
    ["decimal", 10.5],
    ["decimal", "1e5"],
    ["decimal", "10."],
    ["utf8", 5],
    ["bool", "true"],
    ["timestamp", "2026-07-01T10:00:00"],
    ["timestamp", "2026-02-30T10:00:00Z"],
    ["timestamp", "2026-07-01T10:00:00+25:00"],
    ["timestamp", 1782900000000],
    ["date", "2026-02-30"],
    ["date", "2026-07-01T00:00:00Z"],
    ["json", () => undefined],
    ["json", { big: 1n }],
  ])("as %s: %s", (type, value) => {
    expect(rejectionOf(tableOf(type), [{ value }])).toMatchObject({ code: "invalid_row", isRetryable: false });
  });

  it("names the row and the column, and never shows the value", () => {
    const table = tableOf("int64");
    table.append([{ value: 1 }, { value: 2 }]);
    const error = rejectionOf(table, [{ value: 3 }, { value: "a-secret" }]);
    expect(error.violations.map((violation) => violation.field)).toEqual(["rows[3].value"]);
    expect(JSON.stringify([error.message, error.violations])).not.toContain("a-secret");
    expect(error.cause).toBeUndefined();
  });

  it.each([[null], [{}], [{ value: undefined }]])("a row %j without a value the column requires", (row) => {
    const error = rejectionOf(tableOf("utf8", false), [row as unknown as JsonRow]);
    expect(error.violations[0]?.field).toMatch(/^rows\[0\]/);
  });

  it("reads a missing value as null, even under the name of an inherited property", () => {
    const table = new JsonTable({ columns: [{ name: "toString", type: "utf8" }] });
    table.open();
    table.append([{}]);
    expect(table.cell(0, 0).kind).toBe("null");
  });
});

describe("JsonTable with a listener that throws", () => {
  it("reports it and still tells the others", () => {
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const table = tableOf("int64");
    const broken = new Error("broken");
    const later = vi.fn();
    table.subscribe(() => {
      throw broken;
    });
    table.subscribe(later);

    table.open();

    expect(later).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledExactlyOnceWith(broken);
    vi.unstubAllGlobals();
  });
});

describe("JsonTable as a result", () => {
  it("takes a batch whole or not at all, keeps what it had and shows the failure", () => {
    const table = tableOf("int64");
    table.append([{ value: 1 }]);
    const error = rejectionOf(table, [{ value: 2 }, { value: "x" }]);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 1, completeness: "failed", error });
    expect(table.cell(0, 0).text).toBe("1");
  });

  it("ends with the failure the product gives it", () => {
    const table = tableOf("int64");
    const error = ApiError.fromNetworkFailure(new Error("offline"));
    table.fail(error);
    expect(table.getSnapshot()).toMatchObject({ completeness: "failed", error });
    table.open();
    expect(table.getSnapshot().error).toBeUndefined();
  });

  it("ignores what arrives late, before it opens or after it ended", () => {
    const table = new JsonTable({ columns: [{ name: "value", type: "int64" }] });
    const listener = vi.fn();
    table.subscribe(listener);
    table.append([{ value: 1 }]);
    table.close("complete");
    table.reset();
    expect(listener).not.toHaveBeenCalled();
    table.open();
    table.close("complete");
    table.append([{ value: 1 }]);
    table.close("incomplete");
    table.fail(ApiError.fromNetworkFailure(undefined));
    expect(table.getSnapshot()).toMatchObject({ rowCount: 0, completeness: "complete" });
  });

  it("goes back to having nothing on a reset", () => {
    const table = tableOf("int64");
    table.append([{ value: 1 }]);
    table.reset();
    expect(table.columns).toEqual([]);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 0, completeness: "idle" });
  });

  it("takes 200,000 rows in one batch", () => {
    const table = tableOf("int64");
    table.append(Array.from({ length: 200_000 }, (_, value) => ({ value })));
    expect(table.numberAt(199_999, 0)).toBe(199_999);
  });
});
