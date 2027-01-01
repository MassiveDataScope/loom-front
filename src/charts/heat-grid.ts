import type { TabularSource } from "../data/index.js";
import { titleOf } from "../data/tabular-source.js";
import { Categories } from "./categories.js";
import { columnIndexOf } from "./columns.js";

/** More than this freezes the page, and a cell would be under a pixel. */
const MAX_CELLS = 40_000;

export interface GridProblem {
  readonly kind: "repeated_cell" | "too_many_cells";
  /** Counted from 0 in the rows the source holds. */
  readonly row: number;
}

/** The rows of a source laid out as cells, each holding at most one row. */
export class HeatGrid {
  readonly columns = new Categories();
  readonly rows = new Categories();
  /** Rows with no column or no row to go in. */
  excluded = 0;
  problem: GridProblem | undefined;
  private readonly cells = new Map<string, number>();
  private readonly places = new Map<number, readonly [column: number, row: number]>();

  private constructor(
    private readonly source: TabularSource,
    readonly xTitle: string,
    readonly yTitle: string,
    readonly valueName: string,
    private readonly indexes: readonly [x: number, y: number, value: number],
  ) {}

  /**
   * Reads the source as it is now. Answers `undefined` while it has no columns.
   *
   * @throws RangeError when a named column does not exist.
   */
  static read(source: TabularSource, x: string, y: string, value: string): HeatGrid | undefined {
    if (source.columns.length === 0) return undefined;
    const indexOf = (name: string) => columnIndexOf(source.columns, name);
    const indexes = [indexOf(x), indexOf(y), indexOf(value)] as const;
    const [xTitle, yTitle] = [titleOf(source.columns[indexes[0]]), titleOf(source.columns[indexes[1]])];
    const grid = new HeatGrid(source, xTitle, yTitle, value, indexes);
    grid.lay(source.getSnapshot().rowCount);
    return grid;
  }

  private lay(rowCount: number): void {
    for (let row = 0; row < rowCount && !this.problem; row += 1) this.place(row);
  }

  private place(row: number): void {
    const [x, y] = [this.source.cell(row, this.indexes[0]), this.source.cell(row, this.indexes[1])];
    if (x.kind === "null" || y.kind === "null") {
      this.excluded += 1;
      return;
    }
    const at = [this.columns.add(x), this.rows.add(y)] as const;
    const key = at.join();
    if (this.cells.has(key)) this.problem = { kind: "repeated_cell", row };
    else if (this.columns.names.length * this.rows.names.length > MAX_CELLS) {
      this.problem = { kind: "too_many_cells", row };
    }
    this.cells.set(key, row);
    this.places.set(row, at);
  }

  /** Whether there is at least one cell to draw. */
  get hasCells(): boolean {
    return this.cells.size > 0;
  }

  /** The row of the source in a cell, if it has one. */
  rowAt(column: number, row: number): number | undefined {
    return this.cells.get(`${column},${row}`);
  }

  placeOfRow(row: number): readonly [column: number, row: number] | undefined {
    return this.places.get(row);
  }

  /** `null` for a cell with no row or no number. */
  valueAt(column: number, row: number): number | null {
    const held = this.rowAt(column, row);
    return held === undefined ? null : this.source.numberAt(held, this.indexes[2]);
  }

  /** A cell's value as the source shows it; `undefined` for a cell with no row or a null. */
  textAt(column: number, row: number): string | undefined {
    const held = this.rowAt(column, row);
    if (held === undefined) return undefined;
    const cell = this.source.cell(held, this.indexes[2]);
    return cell.kind === "null" ? undefined : cell.text;
  }

  /** The lowest and the highest value of any cell; `undefined` when none has a number. */
  get span(): readonly [number, number] | undefined {
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    for (const row of this.cells.values()) {
      const value = this.source.numberAt(row, this.indexes[2]);
      if (value === null) continue;
      lowest = Math.min(lowest, value);
      highest = Math.max(highest, value);
    }
    return lowest > highest ? undefined : [lowest, highest];
  }
}
