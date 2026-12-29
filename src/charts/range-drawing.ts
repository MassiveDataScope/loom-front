import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotBand } from "./engine/band-marks.js";
import { PointReduction } from "./point-reduction.js";
import { RANGE_SERIES, type RangeBand } from "./range-band.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesData } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";
import { TimeAxisFormat } from "./time-axis-format.js";

export interface RangeDrawingOptions {
  readonly references: readonly ReferenceLine[];
  formatNumber(value: number): string;
  /** Absent for the format the span of x asks for. */
  readonly formatTime: ((value: Date) => string) | undefined;
}

/** The two ends of the band at one x; both null where there is no band. */
interface RangeEnds {
  readonly row: number;
  readonly x: number;
  readonly low: number | null;
  readonly high: number | null;
}

/** A typical value and its range as the engine draws them: the band under the line. */
export class RangeDrawing {
  static of(
    data: SeriesData,
    band: RangeBand,
    { paint, dash }: SeriesStyle,
    { references, formatNumber, formatTime }: RangeDrawingOptions,
  ): PlotContent {
    const rules = references.map(({ value }) => value);
    const xSpan = data.xSpan;
    const ends = RangeDrawing.ends(data, band);
    return {
      isTime: data.isTime,
      x: xSpan,
      y: data.valueSpan(rules, [
        data.valuesOf(RANGE_SERIES.typical),
        ends.map(({ low }) => low),
        ends.map(({ high }) => high),
      ]),
      rules,
      formatNumber,
      formatTime: TimeAxisFormat.of(xSpan, formatTime),
      lines: (width) => [
        { paint, dash, points: PointReduction.across(xSpan, width).reduce(data.pointsOf(RANGE_SERIES.typical)) },
      ],
      bands: (width) => [RangeDrawing.band(ends, paint, PointReduction.across(xSpan, width))],
    };
  }

  /** Read now, so that a drawing kept while the next rows load does not ask a source that has moved on. */
  private static ends(data: SeriesData, band: RangeBand): RangeEnds[] {
    return Array.from({ length: data.count }, (_, position) => {
      const at = { row: data.rowAt(position), x: data.xAt(position) };
      const range = band.at(position);
      return { ...at, low: range?.low ?? null, high: range?.high ?? null };
    });
  }

  /** The rows either edge needs: those the reduction keeps of the minima and those it keeps of the maxima. */
  private static band(ends: readonly RangeEnds[], paint: string, reduction: PointReduction): PlotBand {
    const kept = new Set(
      [ends.map((end) => ({ ...end, y: end.low })), ends.map((end) => ({ ...end, y: end.high }))].flatMap((edge) =>
        reduction.reduce(edge).map(({ row }) => row),
      ),
    );
    return { paint, points: ends.filter(({ row }) => kept.has(row)) };
  }
}
