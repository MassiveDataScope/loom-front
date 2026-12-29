import { useCallback, useMemo } from "react";
import type { TabularSource } from "../data/index.js";
import type { ChartProps } from "./chart-props.js";
import { useSpanWindow, type SpanProps } from "./chart-span.js";
import { SpanChartView } from "./SpanChartView.js";
import { DEFAULT_CHART_LABELS, type ChartLabels } from "./labels.js";
import { RangeBand } from "./range-band.js";
import { RangeDrawing } from "./range-drawing.js";
import { RangeModel } from "./range-model.js";
import type { ChartProblem, ReferenceLine, RowSelection } from "./series.js";
import { SeriesData } from "./series-data.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles, useSourceRead, type ChartSource } from "./use-chart-source.js";
import { useProblemReport } from "./use-problem-report.js";

export type RangeChartProps = ChartProps<RowSelection> &
  SpanProps & {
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

interface RangeRowsOptions {
  readonly source: TabularSource;
  readonly x: string;
  readonly typical: string;
  readonly min: string;
  readonly max: string;
  readonly labels: ChartLabels;
  readonly onProblem: ((problem: ChartProblem) => void) | undefined;
}

/** The rows of a range chart and their band, telling the product of the first inverted one. */
function useRangeRows(rows: ChartSource, { source, x, typical, min, max, labels, onProblem }: RangeRowsOptions) {
  const data = useSourceRead(
    rows,
    useCallback(() => {
      const read = SeriesData.read(source, x, [typical, min, max]);
      return read?.hasValues ? read : undefined;
    }, [source, x, typical, min, max]),
  );
  const band = useMemo(() => data && new RangeBand(data), [data]);
  const inverted = useMemo(() => band?.inverted() ?? [], [band]);
  const [firstInverted] = inverted;
  useProblemReport(
    data && firstInverted !== undefined
      ? {
          kind: "range_inverted",
          row: data.rowAt(firstInverted),
          column: min,
          write: (row, column) => labels.rangeInverted(row, column),
        }
      : undefined,
    rows.firstRow,
    onProblem,
  );
  return { data, band, inverted };
}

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
  const { data, band, inverted } = useRangeRows(rows, {
    source: props.source,
    x,
    typical,
    min,
    max,
    labels,
    onProblem,
  });
  const span = useSpanWindow(props.span);
  const shown = useMemo(() => (span ? data?.within(span) : data), [data, span]);
  const content = useMemo(
    () => data && band && RangeDrawing.of(data, band, style, { references, formatNumber, formatTime, span }),
    [data, band, references, style, formatNumber, formatTime, span],
  );
  const model = shown && new RangeModel(shown, style, firstRow, new RangeBand(shown), labels);

  return (
    <SpanChartView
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
