/** The cells a person has been on, each under a number that outlives a change of the grid. */
export class CellMarks {
  private readonly ids = new Map<string, number>();
  private readonly keys: (readonly [column: string, row: string])[] = [];

  idOf(column: string, row: string): number {
    const key = JSON.stringify([column, row]);
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.keys.push([column, row]) - 1;
      this.ids.set(key, id);
    }
    return id;
  }

  keysOf(id: number): readonly [column: string, row: string] | undefined {
    return this.keys[id];
  }
}
