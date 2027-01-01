import { NULL_TEXT, type CellValue, type DataColumn, type TabularSource } from "../data/index.js";
import { BarStack } from "./bar-stack.js";
import type { ChartLabels } from "./labels.js";
import type { ChartSeries } from "./series.js";

/** The labels the added columns are written with. */
export type BarTableLabels = Pick<ChartLabels, "total" | "shareColumn" | "formatNumber" | "formatShare">;

/**
 * The rows of a source with what stacked bars add to them: the total of each row and, in percent, the share of each
 * series. The rows stay the source's own, computed one at a time as the table asks for them.
 */
export class BarTableSource implements TabularSource {
  /** For each set of columns of the source: the ones shown, and where each series is among its own. */
  private readonly found = new WeakMap<
    readonly DataColumn[],
    { readonly shown: readonly DataColumn[]; readonly indexes: readonly number[] }
  >();

  constructor(
    private readonly source: TabularSource,
    private readonly series: readonly ChartSeries[],
    private readonly hasShares: boolean,
    private readonly labels: BarTableLabels,
  ) {}

  get columns(): readonly DataColumn[] {
    return this.resolved().shown;
  }

  private resolved() {
    const own = this.source.columns;
    let found = this.found.get(own);
    if (!found) {
      const names = [
        this.labels.total,
        ...(this.hasShares ? this.series.map(({ label }) => this.labels.shareColumn(label)) : []),
      ];
      const added = names.map((name) => ({ name, type: "float64", isNullable: true }));
      const indexes = this.series.map(({ column }) => own.findIndex(({ name }) => name === column));
      found = { shown: own.length === 0 ? own : [...own, ...added], indexes };
      this.found.set(own, found);
    }
    return found;
  }

  readonly subscribe = (listener: () => void) => this.source.subscribe(listener);

  readonly getSnapshot = () => this.source.getSnapshot();

  numberAt(row: number, column: number): number | null {
    const added = column - this.source.columns.length;
    return added < 0 ? this.source.numberAt(row, column) : (this.addedAt(row, added) ?? null);
  }

  cell(row: number, column: number): CellValue {
    const added = column - this.source.columns.length;
    if (added < 0) return this.source.cell(row, column);
    const value = this.addedAt(row, added);
    if (value === undefined) return { text: NULL_TEXT, kind: "null", isTruncated: false, fullText: () => NULL_TEXT };
    const text = added === 0 ? this.labels.formatNumber(value) : this.labels.formatShare(value);
    return { text, kind: "number", isTruncated: false, fullText: () => text };
  }

  /** The total of a row, or the share of the series `added` counts from 1. */
  private addedAt(row: number, added: number): number | undefined {
    const stack = this.stackOf(row);
    return added === 0 ? stack.totalOf(0) : stack.shareOf(added - 1, 0);
  }

  private stackOf(row: number): BarStack {
    const { indexes } = this.resolved();
    const valueAt = (series: number) => this.source.numberAt(row, indexes[series]!);
    return new BarStack({ count: 1, valueAt }, indexes.length);
  }
}
