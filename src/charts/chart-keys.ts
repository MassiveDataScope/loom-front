/** Where the reader is: a position along x and a series. */
export interface ChartPlace {
  readonly position: number;
  readonly series: number;
}

/** What a key asks of a chart. */
export type ChartKeyAction =
  ({ readonly kind: "move" } & ChartPlace) | { readonly kind: "select" } | { readonly kind: "close" };

/** The keyboard of a chart. */
export class ChartKeys {
  /**
   * @param positions - How many positions the series being read has.
   * @param across - The position of another series that goes with the one being read; the same one by default.
   */
  constructor(
    private readonly positions: number,
    private readonly series: number,
    private readonly across?: (series: number) => number,
  ) {}

  /**
   * @param at - Where the reader is, if on a point.
   * @returns `undefined` for a key that asks nothing, which the page then handles.
   */
  read(key: string, at: ChartPlace | undefined): ChartKeyAction | undefined {
    if (this.positions === 0) return undefined;
    if (key === "Enter" || key === " ") return at && { kind: "select" };
    if (key === "Escape") return at && { kind: "close" };
    const last = this.positions - 1;
    const position = at?.position;
    const series = at?.series ?? 0;
    const alongX: Partial<Record<string, number>> = {
      ArrowRight: position === undefined ? 0 : Math.min(last, position + 1),
      ArrowLeft: position === undefined ? last : Math.max(0, position - 1),
      Home: 0,
      End: last,
    };
    const along = alongX[key];
    if (along !== undefined) return { kind: "move", position: along, series };
    if (key !== "ArrowUp" && key !== "ArrowDown") return undefined;
    const next = Math.min(this.series - 1, Math.max(0, series + (key === "ArrowDown" ? 1 : -1)));
    return { kind: "move", position: this.across?.(next) ?? position ?? 0, series: next };
  }
}
