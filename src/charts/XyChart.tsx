import { useCallback, useMemo } from "react";
import type { ChartProps } from "./chart-props.js";
import { useSpanWindow, type SpanProps } from "./chart-span.js";
import { SpanChartView } from "./SpanChartView.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import { LineDrawing } from "./line-drawing.js";
import { LineModel } from "./line-model.js";
import type { ChartSeries, ReferenceLine, RowSelection } from "./series.js";
import { SeriesData } from "./series-data.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles, useSourceRead } from "./use-chart-source.js";

export interface XyChartProps extends SpanProps {
  /** The column along x: numbers, or dates and timestamps drawn as UTC time. */
  readonly x: string;
  readonly series: readonly ChartSeries[];
  readonly references?: readonly ReferenceLine[];
}

const NO_REFERENCES: readonly ReferenceLine[] = [];

/** Series over a continuous x: the lines of a line chart, filled down to zero in an area chart. */
export function XyChart({
  labels: labelOverrides,
  x,
  series: seriesProp,
  references: referencesProp = NO_REFERENCES,
  isFilled,
  ...props
}: Readonly<ChartProps<RowSelection> & XyChartProps & { readonly isFilled: boolean }>) {
  const labels = { ...DEFAULT_CHART_LABELS, ...labelOverrides };
  const { formatNumber, formatTime } = labels;
  const series = useByValue(seriesProp);
  const references = useByValue(referencesProp);
  const rows = useChartSource(props.source);
  const { firstRow } = rows;
  const styles = useByValue(useSeriesStyles(series));
  const data = useSourceRead(
    rows,
    useCallback(() => {
      const names = series.map(({ column }) => column);
      const read = SeriesData.read(props.source, x, names);
      return read?.hasValues ? read : undefined;
    }, [props.source, x, series]),
  );
  const span = useSpanWindow(props.span);
  const shown = useMemo(() => (span ? data?.within(span) : data), [data, span]);
  const model = useMemo(() => shown && new LineModel(shown, styles, firstRow), [shown, styles, firstRow]);

  const content = useMemo(
    () => data && new LineDrawing(data, styles, { isFilled, references, formatNumber, formatTime, span }),
    [data, references, styles, isFilled, formatNumber, formatTime, span],
  );

  return (
    <SpanChartView
      {...props}
      labels={labels}
      rows={rows}
      model={model}
      content={content}
      legend={styles}
      references={references}
    />
  );
}
