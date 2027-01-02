/** The row of the column headers, above the first row of data. */
export const HEADER_ROW = -1;

export interface Position {
  readonly row: number;
  readonly column: number;
}

/** The parts of a keyboard event that say what was pressed. */
export interface KeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

const MIRRORED_KEYS: Readonly<Record<string, string>> = { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft" };

/** What the press means where columns run from right to left: the next one is on the left. */
export function mirrored({ key, shiftKey, ctrlKey, metaKey }: KeyPress): KeyPress {
  return { key: MIRRORED_KEYS[key] ?? key, shiftKey, ctrlKey, metaKey };
}

/** What a key asks of the grid. */
export type GridCommand =
  | { readonly kind: "resize"; readonly column: number; readonly direction: 1 | -1 }
  | { readonly kind: "copy" | "open"; readonly at: Position }
  | { readonly kind: "move"; readonly to: Position };

/**
 * The places of a grid at one moment. A row is counted either among those held or in the whole result, which stays
 * put when older rows leave.
 */
export class GridPlaces {
  constructor(
    /** How many rows have left the front of the result. */
    private readonly firstRow: number,
    private readonly rowCount: number,
    private readonly columnCount: number,
  ) {}

  /** A row that has left reads as the oldest one held. */
  toHeld({ row, column }: Position): Position {
    return { row: row === HEADER_ROW ? row : Math.max(0, row - this.firstRow), column };
  }

  toResult({ row, column }: Position): Position {
    return { row: row === HEADER_ROW ? row : this.firstRow + row, column };
  }

  /** The nearest place the grid has, counting among the rows held. */
  clamp({ row, column }: Position): Position {
    return {
      row: Math.min(Math.max(this.rowCount - 1, HEADER_ROW), Math.max(HEADER_ROW, row)),
      column: Math.min(Math.max(this.columnCount - 1, 0), Math.max(0, column)),
    };
  }

  /**
   * @param from - Where the key was pressed, counting among the rows held.
   * @param pageRows - How many rows a page key passes.
   * @returns `undefined` for a key the grid leaves alone. A move may point outside the grid: `clamp` it.
   */
  commandFor({ key, shiftKey, ctrlKey, metaKey }: KeyPress, from: Position, pageRows: number): GridCommand | undefined {
    const { row, column } = from;
    const isOnHeader = row === HEADER_ROW;
    const isModified = ctrlKey || metaKey;

    if (isOnHeader && shiftKey && (key === "ArrowLeft" || key === "ArrowRight")) {
      return { kind: "resize", column, direction: key === "ArrowRight" ? 1 : -1 };
    }
    if (!isOnHeader && isModified && key.toLowerCase() === "c") return { kind: "copy", at: from };
    if (!isOnHeader && key === "Enter") return { kind: "open", at: from };

    const lastColumn = this.columnCount - 1;
    const targets: Record<string, Position> = {
      ArrowUp: { row: row - 1, column },
      ArrowDown: { row: row + 1, column },
      ArrowLeft: { row, column: column - 1 },
      ArrowRight: { row, column: column + 1 },
      PageUp: { row: isOnHeader ? HEADER_ROW : Math.max(0, row - pageRows), column },
      PageDown: { row: row + pageRows, column },
      Home: isModified ? { row: 0, column: 0 } : { row, column: 0 },
      End: isModified ? { row: this.rowCount - 1, column: lastColumn } : { row, column: lastColumn },
    };
    const to = targets[key];
    return to && { kind: "move", to };
  }
}
