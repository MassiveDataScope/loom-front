/** The rows a table shows, in the order it shows them, by key. */
export class RowSet<Row> {
  private readonly rows: ReadonlyMap<string, Row>;
  private readonly keys: readonly string[];

  /** @param sections - What the table draws, one after the other. */
  constructor(sections: readonly { readonly rows: readonly Row[] }[], rowKey: (row: Row) => string) {
    this.rows = new Map(sections.flatMap((section) => section.rows).map((row) => [rowKey(row), row]));
    this.keys = [...this.rows.keys()];
  }

  get isEmpty(): boolean {
    return this.keys.length === 0;
  }

  find(key: string): Row | undefined {
    return this.rows.get(key);
  }

  /** The keys of the rows that pass, in the order shown. */
  keysWhere(isWanted: (row: Row) => boolean): readonly string[] {
    return [...this.rows].filter(([, row]) => isWanted(row)).map(([key]) => key);
  }

  /** The one row the Tab key stops at: the first of the preferred keys that is here, or the first row. */
  tabStop(...preferred: readonly (string | null)[]): string | undefined {
    return preferred.find((key): key is string => key !== null && this.rows.has(key)) ?? this.keys[0];
  }

  /**
   * Where an arrow, Home or End leads from a row: itself at the end it already is.
   *
   * @returns `undefined` for a key that does not move.
   */
  move(press: string, from: string): string | undefined {
    const index = this.keys.indexOf(from);
    const last = this.keys.length - 1;
    const targets: Partial<Record<string, number>> = {
      ArrowUp: Math.max(index - 1, 0),
      ArrowDown: Math.min(index + 1, last),
      Home: 0,
      End: last,
    };
    const target = targets[press];
    return target === undefined ? undefined : this.keys[target];
  }
}
