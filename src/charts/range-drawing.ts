import type { DrawingOptions } from "./drawing-options.js";
import type { PlotBand } from "./engine/band-marks.js";
import type { PlotLine } from "./engine/line-marks.js";
import { PointReduction } from "./point-reduction.js";
import { RANGE_SERIES, RangeBand } from "./range-band.js";
import type { SeriesData, Span } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";
import { XDrawing } from "./x-drawing.js";

/** The two ends of the band at one x; both null where there is no band. */
interface RangeEnds {
  readonly row: number;
  readonly x: number;
  readonly low: number | null;
  readonly high: number | null;
}

/** A typical value and its range as the engine draws them: the band under the line. */
export class RangeDrawing extends XDrawing {
  readonly y: Span;
  private readonly line: readonly { readonly x: number; readonly y: number | null; readonly row: number }[];
  private readonly ends: readonly RangeEnds[];

  constructor(
    data: SeriesData,
    private readonly style: SeriesStyle,
    options: DrawingOptions,
  ) {
    super(data, options);
    const { span } = options;
    const ends = RangeDrawing.endsOf(data, new RangeBand(data));
    const typical = data.pointsOf(RANGE_SERIES.typical);
    this.line = span?.cut(typical, ["y"]) ?? typical;
    this.ends = span?.cut(ends, ["low", "high"]) ?? ends;
    this.y = data.valueSpan(this.rules, [
      data.valuesOf(RANGE_SERIES.typical),
      ends.map(({ low }) => low),
      ends.map(({ high }) => high),
    ]);
  }

  lines(width: number): readonly PlotLine[] {
    const points = PointReduction.across(this.x, width).reduce(this.line);
    const { paint, dash } = this.style;
    return [{ paint, dash, points }];
  }

  /** The rows either edge needs: those the reduction keeps of the minima and those it keeps of the maxima. */
  bands(width: number): readonly PlotBand[] {
    const reduction = PointReduction.across(this.x, width);
    const { ends } = this;
    const kept = new Set(
      [ends.map((end) => ({ ...end, y: end.low })), ends.map((end) => ({ ...end, y: end.high }))].flatMap((edge) =>
        reduction.reduce(edge).map(({ row }) => row),
      ),
    );
    return [{ paint: this.style.paint, points: ends.filter(({ row }) => kept.has(row)) }];
  }

  /** Read now, so that a drawing kept while the next rows load does not ask a source that has moved on. */
  private static endsOf(data: SeriesData, band: RangeBand): RangeEnds[] {
    return Array.from({ length: data.count }, (_, position) => {
      const at = { row: data.rowAt(position), x: data.xAt(position) };
      const range = band.at(position);
      return { ...at, low: range?.low ?? null, high: range?.high ?? null };
    });
  }
}
