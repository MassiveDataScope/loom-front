import { describe, expect, it } from "vitest";
import { CellFormatter } from "../../src/arrow";
import type { JsonColumn, JsonRow, TabularSource } from "../../src/data";
import { ColumnType } from "../../src/ui";
import { describeTabularSourceContract, type TabularSourceHarness } from "../../src/testing/vitest";
import { ArrowHarness, JsonHarness } from "../support/tabular-harness";

describeTabularSourceContract("JsonTable", (columns) => new JsonHarness(columns));
describeTabularSourceContract("ResultBuffer", (columns) => new ArrowHarness(columns));

const COLUMNS: readonly JsonColumn[] = [
  { name: "order_id", type: "int64", isNullable: false },
  { name: "ratio", type: "float64" },
  { name: "amount", type: "decimal" },
  { name: "customer", type: "utf8" },
  { name: "is_paid", type: "bool" },
  { name: "created_at", type: "timestamp" },
  { name: "day", type: "date" },
  { name: "tags", type: "json" },
];
const ROWS: readonly JsonRow[] = [
  {
    order_id: "-9223372036854775808",
    ratio: 1e21,
    amount: "-0.05",
    customer: "long ".repeat(100),
    is_paid: false,
    created_at: "1969-12-31T23:59:59.999Z",
    day: "1969-12-31",
    tags: ["ñ", '"quoted"'],
  },
  { order_id: 7, ratio: "-Infinity", amount: "1234567.00", customer: "", is_paid: null, created_at: null, tags: [] },
  { order_id: 0, ratio: 1e-7, amount: null, customer: null, day: "2028-02-29", tags: null },
];

/** Everything a view can read from a source. */
class SourceReading {
  static of(source: TabularSource) {
    const { rowCount, completeness } = source.getSnapshot();
    return {
      rowCount,
      completeness,
      // The spelling of a type belongs to each format (`int64`, `Int64`); its family is what a view goes by.
      columns: source.columns.map(({ name, type, isNullable }) => [name, ColumnType.parse(type).family, isNullable]),
      cells: Array.from({ length: rowCount }, (_, row) =>
        source.columns.map((_, column) => {
          const { text, kind, isTruncated, fullText } = source.cell(row, column);
          return { text, kind, isTruncated, fullText: fullText(), number: source.numberAt(row, column) };
        }),
      ),
    };
  }

  static ofRows(harness: TabularSourceHarness) {
    harness.open();
    harness.append(ROWS);
    harness.close("complete");
    return SourceReading.of(harness.source);
  }
}

describe("the same rows in JSON and in Arrow (SC-001)", () => {
  it.each([
    ["without a locale", {}],
    ["in es-ES, Madrid time", { locale: "es-ES", timeZone: "Europe/Madrid" }],
    ["in en-US", { locale: "en-US" }],
  ])("read exactly alike %s", (_, format) => {
    const fromJson = SourceReading.ofRows(new JsonHarness(COLUMNS, format));
    const fromArrow = SourceReading.ofRows(new ArrowHarness(COLUMNS, new CellFormatter(format)));
    expect(fromJson.cells).toHaveLength(ROWS.length);
    expect(fromJson).toEqual(fromArrow);
  });
});
