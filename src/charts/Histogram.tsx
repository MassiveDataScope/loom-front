import { useMemo } from "react";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { HistogramBins } from "./histogram-bins.js";
import { HistogramModel } from "./histogram-model.js";
import { HistogramTable } from "./HistogramTable.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import type { IntervalSelection } from "./series.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles } from "./use-chart-source.js";

export type HistogramProps = ChartProps<IntervalSelection> & {
  /** The column whose values are counted, unaggregated. */
  readonly value: string;
  /**
   * How many equal intervals from the lowest value to the highest. By default the edges are round numbers, in about
   * as many intervals as Sturges' rule gives: one more than log2 of the number of values, rounded up.
   */
  readonly binCount?: number;
};

/** How the values of a column spread: how many fall in each of a series of equal intervals. */
export function Histogram({ labels: labelOverrides, value, binCount, ...props }: Readonly<HistogramProps>) {
  const labels = useMemo(() => ({ ...DEFAULT_CHART_LABELS, ...labelOverrides }), [labelOverrides]);
  const { formatNumber } = labels;
  const rows = useChartSource(props.source);
  const { snapshot, columns } = rows;
  const [lineStyle] = useSeriesStyles([{ column: value, label: value }], true);
  const style = useByValue({ ...lineStyle!, glyph: { hatch: 0 } });
  // `snapshot` is a dependency although it is not read here: the rows change behind `source`.
  const bins = useMemo(() => {
    void snapshot;
    void columns;
    return HistogramBins.read(props.source, value, binCount);
  }, [props.source, snapshot, columns, value, binCount]);
  const counted = bins && bins.bins.length > 0 ? bins : undefined;

  const model = useMemo(() => counted && new HistogramModel(counted, style, labels), [counted, style, labels]);
  const { paint } = style;
  const content = useMemo((): PlotContent | undefined => {
    if (!counted) return undefined;
    const all = counted.bins;
    return {
      isTime: false,
      x: [all[0]!.from, all.at(-1)!.to],
      y: [0, Math.max(...all.map(({ count }) => count))],
      rules: [],
      formatNumber,
      lines: () => [],
      shapes: () => [{ paint, hatch: 0, boxes: all.map(({ from, to, count }) => ({ x1: from, x2: to, y: count })) }],
    };
  }, [counted, paint, formatNumber]);

  return (
    <ChartView
      {...props}
      labels={labels}
      rows={rows}
      model={model}
      content={content}
      legend={[]}
      references={[]}
      note={bins && bins.excluded > 0 ? labels.excluded(bins.excluded) : undefined}
      summary={counted ? <HistogramTable bins={counted} labels={labels} /> : null}
    />
  );
}
