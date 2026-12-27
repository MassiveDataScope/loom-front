import { describe, expect, it, vi } from "vitest";
import type { JsonColumn, JsonRow, TabularSource } from "../../data/index.js";

/** A source under test, and how to feed it. */
export interface TabularSourceHarness {
  readonly source: TabularSource;
  /** Starts a new result, discarding the previous one. */
  open(): void;
  /** Adds rows to the open result, converted from JSON to whatever the source reads. */
  append(rows: readonly JsonRow[]): void;
  close(reason: "complete" | "incomplete"): void;
}

/** Builds a source for these columns that has not started yet: a new one for each case. */
export type TabularSourceFactory = (columns: readonly JsonColumn[]) => TabularSourceHarness;

const COLUMNS: readonly JsonColumn[] = [
  { name: "id", type: "int64", isNullable: false },
  { name: "ratio", type: "float64" },
  { name: "amount", type: "decimal" },
  { name: "customer", type: "utf8" },
  { name: "is_active", type: "bool" },
  { name: "created_at", type: "timestamp" },
  { name: "day", type: "date" },
  { name: "tags", type: "json" },
];
const COLUMN_INDEXES = COLUMNS.map((_, index) => index);

const WHOLE_ROW: JsonRow = {
  id: "9007199254740993",
  ratio: 0.1,
  amount: "10.50",
  customer: "Ana",
  is_active: true,
  created_at: "2026-07-01T10:00:00.120Z",
  day: "2026-07-01",
  tags: ["a", "b"],
};
const WHOLE_ROW_TEXTS = [
  "9007199254740993",
  "0.1",
  "10.50",
  "Ana",
  "true",
  "2026-07-01T10:00:00.120Z",
  "2026-07-01",
  '["a","b"]',
];
const WHOLE_ROW_KINDS = ["number", "number", "number", "text", "text", "temporal", "temporal", "nested"];
/** The id is the nearest double, good enough to place a mark; its exact value is the cell's text. */
const WHOLE_ROW_NUMBERS = [Number("9007199254740993"), 0.1, 10.5, null, null, 1782900000120, 1782864000000, null];

const NULL_ROW: JsonRow = {
  id: 2,
  ratio: null,
  amount: null,
  customer: null,
  is_active: null,
  created_at: null,
  day: null,
  tags: null,
};

/** What every `TabularSource` promises (its TSDoc), whatever format its rows arrive in. */
export function describeTabularSourceContract(name: string, makeHarness: TabularSourceFactory): void {
  describe(`${name} honours the TabularSource contract`, () => {
    const openHarness = (): TabularSourceHarness => {
      const harness = makeHarness(COLUMNS);
      harness.open();
      return harness;
    };

    it("has no columns and no rows before its first result", () => {
      const { source } = makeHarness(COLUMNS);
      expect(source.columns).toEqual([]);
      expect(source.getSnapshot()).toMatchObject({ rowCount: 0, completeness: "idle" });
    });

    it("names its columns in order and says which may be null", () => {
      const { source } = openHarness();
      expect(source.columns.map((column) => [column.name, column.isNullable])).toEqual(
        COLUMNS.map((column) => [column.name, column.isNullable ?? true]),
      );
    });

    it("reads the exact text and the kind of every value", () => {
      const harness = openHarness();
      harness.append([WHOLE_ROW]);
      const cells = COLUMN_INDEXES.map((column) => harness.source.cell(0, column));
      expect(cells.map((cell) => cell.fullText())).toEqual(WHOLE_ROW_TEXTS);
      expect(cells.map((cell) => cell.kind)).toEqual(WHOLE_ROW_KINDS);
    });

    it("gives a position to numbers, dates and instants, and to nothing else", () => {
      const harness = openHarness();
      harness.append([WHOLE_ROW, { ...WHOLE_ROW, ratio: "NaN" }]);
      expect(COLUMN_INDEXES.map((column) => harness.source.numberAt(0, column))).toEqual(WHOLE_ROW_NUMBERS);
      expect(harness.source.numberAt(1, 1)).toBeNull();
    });

    it("reads a null as a null, never as a zero or an empty text", () => {
      const harness = openHarness();
      harness.append([NULL_ROW]);
      const nullable = COLUMN_INDEXES.slice(1);
      expect(nullable.map((column) => harness.source.cell(0, column).kind)).toEqual(nullable.map(() => "null"));
      expect(nullable.map((column) => harness.source.numberAt(0, column))).toEqual(nullable.map(() => null));
    });

    it("keeps the rows that arrived when the result is cut short", () => {
      const harness = openHarness();
      harness.append([WHOLE_ROW]);
      harness.append([NULL_ROW]);
      harness.close("incomplete");
      expect(harness.source.getSnapshot()).toMatchObject({ rowCount: 2, completeness: "incomplete" });
      expect(harness.source.cell(1, 0).fullText()).toBe("2");
    });

    it("discards the previous rows when a new result opens", () => {
      const harness = openHarness();
      harness.append([WHOLE_ROW]);
      harness.close("complete");
      harness.open();
      expect(harness.source.getSnapshot()).toMatchObject({ rowCount: 0, completeness: "open" });
    });

    it("gives each result its own columns, so that a view can tell one result from the next", () => {
      const harness = openHarness();
      const columns = harness.source.columns;
      harness.append([WHOLE_ROW]);
      harness.close("complete");
      expect(harness.source.columns).toBe(columns);
      harness.open();
      expect(harness.source.columns).not.toBe(columns);
      expect(harness.source.columns).toEqual(columns);
    });

    it("answers the same snapshot and the same columns until something changes", () => {
      const harness = openHarness();
      const { source } = harness;
      const [snapshot, columns] = [source.getSnapshot(), source.columns];
      expect(source.getSnapshot()).toBe(snapshot);
      expect(source.columns).toBe(columns);
      harness.append([WHOLE_ROW]);
      expect(source.getSnapshot()).not.toBe(snapshot);
      expect(source.getSnapshot().revision).toBeGreaterThan(snapshot.revision);
    });

    it("tells its listeners of every change until they leave, with its methods detached from it", () => {
      const harness = openHarness();
      const { subscribe, getSnapshot } = harness.source;
      const listener = vi.fn();
      const unsubscribe = subscribe(listener);
      harness.append([WHOLE_ROW]);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(getSnapshot().rowCount).toBe(1);
      unsubscribe();
      harness.close("complete");
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("refuses a row or a column out of range", () => {
      const harness = openHarness();
      harness.append([WHOLE_ROW]);
      for (const [row, column] of [
        [1, 0],
        [-1, 0],
        [0, COLUMNS.length],
      ] as const) {
        expect(() => harness.source.cell(row, column)).toThrow(RangeError);
        expect(() => harness.source.numberAt(row, column)).toThrow(RangeError);
      }
    });
  });
}
