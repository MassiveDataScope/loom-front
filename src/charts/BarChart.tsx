import { useMemo } from "react";
import { BarModel } from "./bar-model.js";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import type { ChartSeries, ReferenceLine, RowSelection } from "./series.js";
import { SeriesPalette } from "./series-palette.js";
import { SeriesData } from "./series-data.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles } from "./use-chart-source.js";

export type BarChartProps = ChartProps<RowSelection> & {
  /** The column that names each group of bars. Every row is a group, in the order of the rows, repeated name or not. */
  readonly category: string;
  readonly series: readonly ChartSeries[];
  readonly references?: readonly ReferenceLine[];
};

const NO_REFERENCES: readonly ReferenceLine[] = [];

/** A group of vertical bars per row, one per series, from zero. */
export function BarChart({
  labels: labelOverrides,
  category,
  series: seriesProp,
  references: referencesProp = NO_REFERENCES,
  ...props
}: Readonly<BarChartProps>) {
  const labels = { ...DEFAULT_CHART_LABELS, ...labelOverrides };
  const { formatNumber } = labels;
  const series = useByValue(seriesProp);
  const references = useByValue(referencesProp);
  const rows = useChartSource(props.source);
  const { snapshot, columns, firstRow } = rows;
  const lineStyles = useSeriesStyles(series, true);
  const styles = useByValue(
    lineStyles.map((style) => ({ ...style, glyph: { hatch: SeriesPalette.variantOf(style) } })),
  );
  // `snapshot` is a dependency although it is not read here: the rows change behind `source`.
  const data = useMemo(() => {
    void snapshot;
    void columns;
    const names = series.map(({ column }) => column);
    const read = SeriesData.readRows(props.source, category, names);
    return read?.hasValues ? read : undefined;
  }, [props.source, snapshot, columns, category, series]);
  const model = useMemo(() => data && new BarModel(data, styles, firstRow), [data, styles, firstRow]);

  const content = useMemo((): PlotContent | undefined => {
    if (!data || !model) return undefined;
    const rules = references.map(({ value }) => value);
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    const names = Array.from({ length: data.count }, (_, position) => data.xText(position));
    return {
      isTime: false,
      x: [-0.5, data.count - 0.5],
      y: data.valueSpan([0, ...rules]),
      rules,
      formatNumber,
      categories: { count: data.count, label: (place) => names[place] ?? "" },
      lines: () => [],
      shapes: () =>
        styles.map(({ paint, glyph }, index) => ({ paint, hatch: glyph.hatch, boxes: model.boxesOf(index) })),
    };
  }, [data, model, references, styles, formatNumber]);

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
