import type { CellValue } from "../data/index.js";

/** The categories of one side of a grid, in the order of their first row. */
export class Categories {
  private readonly places = new Map<string, number>();
  /** The exact text of each, which tells it apart. */
  readonly keys: string[] = [];
  /** What a person reads of each; two may read alike. */
  readonly names: string[] = [];

  add(cell: CellValue): number {
    const key = cell.fullText();
    const held = this.places.get(key);
    if (held !== undefined) return held;
    this.places.set(key, this.keys.length);
    this.names.push(cell.text);
    return this.keys.push(key) - 1;
  }

  /** @returns -1 for a key it does not hold. */
  placeOf(key: string): number {
    return this.places.get(key) ?? -1;
  }
}
