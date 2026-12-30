import { ColumnTitles } from "../data/column-titles.js";
import type { TabularSource } from "../data/index.js";
import { Categories } from "./heat-grid.js";
import { SeriesData } from "./series-data.js";
import type { ChartSeries } from "./series.js";

/** The rows of a source as the points of a scatter chart, split into their groups. */
export class ScatterRows {
  private constructor(
    readonly data: SeriesData,
    /** One series per group, in the order of their first row: its column is the group's exact text. */
    readonly series: readonly ChartSeries[],
    /** The positions of `data` in each group, in order of x. */
    readonly groups: readonly (readonly number[])[],
    readonly yTitle: string,
  ) {}

  /**
   * Reads the source as it is now. Answers `undefined` while there is no point to draw. A row with no y is in no group.
   * Without `group`, all points form one, titled as the column of `y`.
   *
   * @throws RangeError when a named column does not exist.
   */
  static read(source: TabularSource, x: string, y: string, group?: string): ScatterRows | undefined {
    const data = SeriesData.read(source, x, [y]);
    if (!data?.hasValues) return undefined;
    const groupColumn = group === undefined ? undefined : source.columns.findIndex(({ name }) => name === group);
    if (groupColumn === -1) throw new RangeError(`the source has no column "${group}"`);
    const yTitle = new ColumnTitles(source.columns).titleAt(source.columns.findIndex(({ name }) => name === y));
    const groups = new Categories();
    const groupOf = (row: number) => (groupColumn === undefined ? 0 : groups.add(source.cell(row, groupColumn)));
    // Placed in the source's order of rows, so that a group keeps its colour however x sorts them.
    const { rowCount } = source.getSnapshot();
    for (let row = 0; row < rowCount; row += 1) groupOf(row);
    const members = Array.from({ length: Math.max(1, groups.keys.length) }, () => [] as number[]);
    for (let position = 0; position < data.count; position += 1) {
      if (data.valueAt(0, position) !== null) members[groupOf(data.rowAt(position))]!.push(position);
    }
    const held = members.flatMap((positions, group) =>
      positions.length === 0
        ? []
        : [{ series: { column: groups.keys[group] ?? y, label: groups.names[group] ?? yTitle }, positions }],
    );
    return new ScatterRows(
      data,
      held.map(({ series }) => series),
      held.map(({ positions }) => positions),
      yTitle,
    );
  }
}
