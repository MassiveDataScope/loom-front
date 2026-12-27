/** A point of a series and the row it comes from. A null `y` is a gap. */
export interface SeriesPoint {
  readonly row: number;
  readonly x: number;
  readonly y: number | null;
}

/** The points of one column of pixels, seen one at a time. */
class PixelColumn {
  private gap: SeriesPoint | undefined;
  private first: SeriesPoint | undefined;
  private last: SeriesPoint | undefined;
  private lowest: SeriesPoint | undefined;
  private highest: SeriesPoint | undefined;

  constructor(readonly pixel: number) {}

  add(point: SeriesPoint): void {
    if (point.y === null) {
      this.gap ??= point;
      return;
    }
    this.first ??= point;
    this.last = point;
    if (point.y < (this.lowest?.y ?? Number.POSITIVE_INFINITY)) this.lowest = point;
    if (point.y > (this.highest?.y ?? Number.NEGATIVE_INFINITY)) this.highest = point;
  }

  /** The points its drawing can show, each once, by row. */
  shownPoints(): SeriesPoint[] {
    const shown = new Set([this.gap, this.first, this.lowest, this.highest, this.last]);
    return [...shown].filter((point) => point !== undefined).sort((one, other) => one.row - other.row);
  }
}

/**
 * Leaves the points of a series that its drawing can show: for each column of pixels, the first, the lowest, the
 * highest, the last and one gap. What remains are points of the series, never averages, so each still leads to its row.
 */
export class PointReduction {
  static readonly MAX_POINTS_PER_PIXEL = 5;

  /** @param pixelOf - Where a value of x falls across the drawing, in pixels. */
  constructor(private readonly pixelOf: (x: number) => number) {}

  /** @param points - In the order of their rows. */
  reduce(points: readonly SeriesPoint[]): SeriesPoint[] {
    const reduced: SeriesPoint[] = [];
    let column: PixelColumn | undefined;
    for (const point of points) {
      const pixel = Math.floor(this.pixelOf(point.x));
      if (column?.pixel !== pixel) {
        if (column) reduced.push(...column.shownPoints());
        column = new PixelColumn(pixel);
      }
      column.add(point);
    }
    if (column) reduced.push(...column.shownPoints());
    return reduced;
  }
}
