import { useMemo } from "react";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import { LineModel } from "./line-model.js";
import { PointReduction } from "./point-reduction.js";
import type { ChartSeries, ReferenceLine, RowSelection } from "./series.js";
import { SeriesData } from "./series-data.js";
import { TimeAxisFormat } from "./time-axis-format.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles } from "./use-chart-source.js";

export interface XyChartProps {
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
  const { snapshot, columns, firstRow } = rows;
  const styles = useByValue(useSeriesStyles(series));
  // `snapshot` is a dependency although it is not read here: the rows change behind `source`.
  const data = useMemo(() => {
    void snapshot;
    void columns;
    const names = series.map(({ column }) => column);
    const read = SeriesData.read(props.source, x, names);
    return read?.hasValues ? read : undefined;
  }, [props.source, snapshot, columns, x, series]);
  const model = useMemo(() => data && new LineModel(data, styles, firstRow), [data, styles, firstRow]);

  const content = useMemo((): PlotContent | undefined => {
    if (!data) return undefined;
    const rules = references.map(({ value }) => value);
    const xSpan = data.xSpan;
    return {
      isTime: data.isTime,
      x: xSpan,
      y: data.valueSpan(isFilled ? [0, ...rules] : rules),
      rules,
      formatNumber,
      formatTime: formatTime ?? new TimeAxisFormat(xSpan[1] - xSpan[0]).format,
      lines: (width) => {
        const perUnit = width / (xSpan[1] - xSpan[0] || 1);
        const reduction = new PointReduction((value) => (value - xSpan[0]) * perUnit);
        return styles.map(({ paint, dash }, index) => ({
          paint,
          dash,
          isFilled,
          points: reduction.reduce(data.pointsOf(index)),
        }));
      },
    };
  }, [data, references, styles, isFilled, formatNumber, formatTime]);

  return (
    <ChartView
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
