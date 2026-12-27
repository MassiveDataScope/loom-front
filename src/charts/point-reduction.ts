/** A point of a series and the row it comes from. A null `y` is a gap. */
export interface SeriesPoint {
  readonly row: number;
  readonly x: number;
  readonly y: number | null;
}

/** The points of one column of pixels, in order of x. */
class PixelColumn {
  private readonly points: SeriesPoint[] = [];
  private first: SeriesPoint | undefined;
  private last: SeriesPoint | undefined;
  private lowest: SeriesPoint | undefined;
  private highest: SeriesPoint | undefined;

  constructor(readonly pixel: number) {}

  add(point: SeriesPoint): void {
    this.points.push(point);
    if (point.y === null) return;
    this.first ??= point;
    this.last = point;
    if (point.y < (this.lowest?.y ?? Number.POSITIVE_INFINITY)) this.lowest = point;
    if (point.y > (this.highest?.y ?? Number.NEGATIVE_INFINITY)) this.highest = point;
  }

  /** The points its drawing can show, in the order they came, with one gap wherever the line breaks between them. */
  shownPoints(): SeriesPoint[] {
    const values = new Set([this.first, this.lowest, this.highest, this.last]);
    const shown: SeriesPoint[] = [];
    for (const point of this.points) {
      const isNewGap = point.y === null && shown.at(-1)?.y !== null;
      if (isNewGap || values.has(point)) shown.push(point);
    }
    return shown;
  }
}

/**
 * Leaves the points of a series that its drawing can show: for each column of pixels, the first, the lowest, the
 * highest and the last, and a gap wherever the line breaks before, between or after them. What remains are points of
 * the series, never averages, so each still leads to its row.
 */
export class PointReduction {
  static readonly MAX_POINTS_PER_PIXEL = 9;

  /** @param pixelOf - Where a value of x falls across the drawing, in pixels. */
  constructor(private readonly pixelOf: (x: number) => number) {}

  /** The reduction of a drawing `width` pixels wide whose x runs over the span. */
  static across([from, to]: readonly [number, number], width: number): PointReduction {
    const perUnit = width / (to - from || 1);
    return new PointReduction((value) => (value - from) * perUnit);
  }

  /** @param points - In order of x. */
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
