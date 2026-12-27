/** The box a trend is drawn in, in its own units, with room above and below for the stroke and the dot. */
export const TREND_BOX = { width: 100, height: 32, margin: 2 } as const;

/** The path of a small line over values evenly apart, broken where one is missing. */
export class TrendPath {
  private constructor(
    /** The whole line. A value with no neighbour is a stroke of no length, which round caps show as a dot. */
    readonly line: string,
    /** The last value, as a stroke of no length. */
    readonly end: string,
  ) {}

  /** Answers `undefined` when no value can be drawn. A value that is not finite counts as missing. */
  static of(values: readonly (number | null)[]): TrendPath | undefined {
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    for (const value of values) {
      if (value === null || !Number.isFinite(value)) continue;
      lowest = Math.min(lowest, value);
      highest = Math.max(highest, value);
    }
    if (lowest > highest) return undefined;
    const points = values.map((value, index) =>
      value === null || !Number.isFinite(value)
        ? null
        : TrendPath.point(index, values.length, TrendPath.heightOf(value, lowest, highest)),
    );
    const runs: string[][] = [[]];
    for (const point of points) {
      if (point === null) runs.push([]);
      else runs.at(-1)!.push(point);
    }
    const line = runs
      .filter((run) => run.length > 0)
      .map((run) => `M${run[0]!}${(run.length === 1 ? run : run.slice(1)).map((point) => `L${point}`).join("")}`)
      .join("");
    const last = points.filter((point) => point !== null).at(-1)!;
    return new TrendPath(line, `M${last}L${last}`);
  }

  /** Halved before subtracting, so that the widest spread does not overflow. */
  private static heightOf(value: number, lowest: number, highest: number): number {
    const share = lowest === highest ? 0.5 : (value / 2 - lowest / 2) / (highest / 2 - lowest / 2);
    const { height, margin } = TREND_BOX;
    return height - margin - share * (height - 2 * margin);
  }

  private static point(index: number, count: number, y: number): string {
    const x = count === 1 ? TREND_BOX.width / 2 : (index / (count - 1)) * TREND_BOX.width;
    return `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`;
  }
}
