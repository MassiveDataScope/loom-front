import type { TabularSource } from "../data/index.js";
import { SeriesData } from "./series-data.js";

/** The rows of a source as the points of a scatter chart, split into their groups. */
export class ScatterRows {
  private constructor(
    readonly data: SeriesData,
    /** Group names, in the order of their first row. */
    readonly names: readonly string[],
    /** The positions of `data` in each group, in order of x. */
    readonly groups: readonly (readonly number[])[],
  ) {}

  /**
   * Reads the source as it is now. Answers `undefined` while there is no point to draw. A row with no y is in no group.
   * Without `group`, all points form one, named after `y`.
   *
   * @throws RangeError when a named column does not exist.
   */
  static read(source: TabularSource, x: string, y: string, group?: string): ScatterRows | undefined {
    const data = SeriesData.read(source, x, [y]);
    if (!data?.hasValues) return undefined;
    const groupColumn = group === undefined ? undefined : source.columns.findIndex(({ name }) => name === group);
    if (groupColumn === -1) throw new RangeError(`the source has no column "${group}"`);
    const nameOf = (row: number) => (groupColumn === undefined ? y : source.cell(row, groupColumn).fullText());
    const members = new Map<string, number[]>();
    // Named by the source's order of rows, so that a group keeps its colour however x sorts them.
    const { rowCount } = source.getSnapshot();
    for (let row = 0; row < rowCount; row += 1) members.set(nameOf(row), []);
    for (let position = 0; position < data.count; position += 1) {
      if (data.valueAt(0, position) !== null) members.get(nameOf(data.rowAt(position)))!.push(position);
    }
    const held = [...members].filter(([, positions]) => positions.length > 0);
    return new ScatterRows(
      data,
      held.map(([name]) => name),
      held.map(([, positions]) => positions),
    );
  }
}
