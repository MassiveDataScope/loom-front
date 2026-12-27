import { useCallback, useMemo } from "react";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import { PointReduction } from "./point-reduction.js";
import { RangeBand, RANGE_SERIES } from "./range-band.js";
import { RangeModel } from "./range-model.js";
import type { ChartProblem, ReferenceLine, RowSelection } from "./series.js";
import { SeriesData } from "./series-data.js";
import { TimeAxisFormat } from "./time-axis-format.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles, useSourceRead } from "./use-chart-source.js";
import { useProblemReport } from "./use-problem-report.js";

export type RangeChartProps = ChartProps<RowSelection> & {
  /** The column along x: numbers, or dates and timestamps drawn as UTC time. */
  readonly x: string;
  /** The column of the typical value, drawn as a line; a null breaks the line and leaves the band. */
  readonly typical: string;
  /**
   * The columns of the range, drawn as a band. A row where either is null, or where the minimum is above the maximum,
   * has no band; its typical value is still drawn.
   */
  readonly min: string;
  readonly max: string;
  readonly references?: readonly ReferenceLine[];
  /** Told of the first row whose minimum is above its maximum; the chart also says on screen how many there are. */
  readonly onProblem?: (problem: ChartProblem) => void;
};

const NO_REFERENCES: readonly ReferenceLine[] = [];

/** A typical value over a continuous x, inside the range the rows give for it. */
export function RangeChart({
  labels: labelOverrides,
  x,
  typical,
  min,
  max,
  references: referencesProp = NO_REFERENCES,
  onProblem,
  ...props
}: Readonly<RangeChartProps>) {
  const labels = useMemo(() => ({ ...DEFAULT_CHART_LABELS, ...labelOverrides }), [labelOverrides]);
  const { formatNumber, formatTime } = labels;
  const references = useByValue(referencesProp);
  const rows = useChartSource(props.source);
  const { firstRow } = rows;
  const [lineStyle] = useSeriesStyles([{ column: typical, label: labels.typical }]);
  const style = useByValue(lineStyle!);
  const data = useSourceRead(
    rows,
    useCallback(() => {
      const read = SeriesData.read(props.source, x, [typical, min, max]);
      return read?.hasValues ? read : undefined;
    }, [props.source, x, typical, min, max]),
  );
  const band = useMemo(() => data && new RangeBand(data), [data]);
  const inverted = useMemo(() => band?.inverted() ?? [], [band]);
  const problem = ((): ChartProblem | undefined => {
    const [first] = inverted;
    if (!data || first === undefined) return undefined;
    const row = firstRow + data.rowAt(first);
    return { kind: "range_inverted", row, column: min, message: labels.rangeInverted(row, min) };
  })();
  useProblemReport(problem, onProblem);

  const content = useMemo((): PlotContent | undefined => {
    if (!data || !band) return undefined;
    const rules = references.map(({ value }) => value);
    const xSpan = data.xSpan;
    const ends = Array.from({ length: data.count }, (_, position) => {
      const at = { row: data.rowAt(position), x: data.xAt(position) };
      const range = band.at(position);
      return { ...at, low: range?.low ?? null, high: range?.high ?? null };
    });
    const reduce = (width: number) => {
      const perUnit = width / (xSpan[1] - xSpan[0] || 1);
      return new PointReduction((value) => (value - xSpan[0]) * perUnit);
    };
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
      formatTime: formatTime ?? new TimeAxisFormat(xSpan[1] - xSpan[0]).format,
      lines: (width) => [
        {
          paint: style.paint,
          dash: style.dash,
          points: reduce(width).reduce(data.pointsOf(RANGE_SERIES.typical)),
        },
      ],
      // The rows either edge needs: those the reduction keeps of the minima and those it keeps of the maxima.
      bands: (width) => {
        const reduction = reduce(width);
        const kept = new Set(
          [ends.map((end) => ({ ...end, y: end.low })), ends.map((end) => ({ ...end, y: end.high }))].flatMap((edge) =>
            reduction.reduce(edge).map(({ row }) => row),
          ),
        );
        return [{ paint: style.paint, points: ends.filter(({ row }) => kept.has(row)) }];
      },
    };
  }, [data, band, references, style, formatNumber, formatTime]);
  const model = data && band && new RangeModel(data, style, firstRow, band, labels);

  return (
    <ChartView
      {...props}
      labels={labels}
      rows={rows}
      model={model}
      content={content}
      legend={[style, { ...style, column: "range", label: labels.range, glyph: { isBand: true } }]}
      references={references}
      {...(inverted.length > 0 && { note: labels.invertedRows(inverted.length) })}
    />
  );
}
