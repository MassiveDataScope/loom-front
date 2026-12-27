import { useCallback, useMemo } from "react";
import { BarModel } from "./bar-model.js";
import { BarStack, type BarLayout } from "./bar-stack.js";
import { BarTableSource } from "./bar-table-source.js";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import type { ChartProblem, ChartSeries, ReferenceLine, RowSelection } from "./series.js";
import { SeriesPalette } from "./series-palette.js";
import { SeriesData } from "./series-data.js";
import { useByValue } from "./use-by-value.js";
import { useProblemReport } from "./use-problem-report.js";
import { useChartSource, useSeriesStyles, useSourceRead } from "./use-chart-source.js";

export type BarChartProps = ChartProps<RowSelection> & {
  /** The column that names each group of bars. Every row is a group, in the order of the rows, repeated name or not. */
  readonly category: string;
  readonly series: readonly ChartSeries[];
  readonly references?: readonly ReferenceLine[];
  /**
   * Which way the bars grow. `horizontal` lays the categories down the side, the first row on top, and grows the bars
   * to the right. The keys keep their meaning: Left and Right are the previous and next row, so Right goes one down,
   * and Up and Down the previous and next series.
   */
  readonly orientation?: "vertical" | "horizontal";
  /**
   * How the series of a row lie: side by side, piled with their total, or piled as shares of it out of 100, where
   * `references` are shares too. Piled bars refuse negative values.
   */
  readonly layout?: BarLayout;
  /** Told once of rows that cannot be drawn, which the chart also says on screen. */
  readonly onProblem?: (problem: ChartProblem) => void;
};

const NO_REFERENCES: readonly ReferenceLine[] = [];

/** Bars per row from zero, one per series. */
export function BarChart({
  labels: labelOverrides,
  category,
  series: seriesProp,
  references: referencesProp = NO_REFERENCES,
  orientation = "vertical",
  layout = "grouped",
  onProblem,
  ...props
}: Readonly<BarChartProps>) {
  const labels = { ...DEFAULT_CHART_LABELS, ...labelOverrides };
  const { total: totalName, shareColumn, formatNumber, formatShare } = labels;
  // The axis and the references of shares are written as shares.
  const formatAxis = layout === "percent" ? formatShare : formatNumber;
  const series = useByValue(seriesProp);
  const references = useByValue(referencesProp);
  const rows = useChartSource(props.source);
  const { firstRow } = rows;
  const lineStyles = useSeriesStyles(series, true);
  const styles = useByValue(
    lineStyles.map((style) => ({ ...style, glyph: { hatch: SeriesPalette.variantOf(style) } })),
  );
  const data = useSourceRead(
    rows,
    useCallback(() => {
      const names = series.map(({ column }) => column);
      const read = SeriesData.readRows(props.source, category, names);
      return read?.hasValues ? read : undefined;
    }, [props.source, category, series]),
  );
  const refused = useMemo(
    () => (data && layout !== "grouped" ? new BarStack(data, series.length).firstRefused() : undefined),
    [data, series, layout],
  );
  const problem = ((): ChartProblem | undefined => {
    if (!data || !refused) return undefined;
    const row = firstRow + data.rowAt(refused.position);
    const column = series[refused.series]!.column;
    const write = refused.kind === "negative_in_stack" ? labels.negativeInStack : labels.totalTooLarge;
    return { kind: refused.kind, row, column, message: write(row, column) };
  })();
  useProblemReport(problem, onProblem);
  const model = data && !refused ? new BarModel(data, styles, firstRow, layout, labels) : undefined;
  const tableSource = useMemo(
    () =>
      layout === "grouped"
        ? undefined
        : new BarTableSource(props.source, series, layout === "percent", {
            total: totalName,
            shareColumn,
            formatNumber,
            formatShare,
          }),
    [props.source, series, layout, totalName, shareColumn, formatNumber, formatShare],
  );

  const content = useMemo((): PlotContent | undefined => {
    if (!data || refused) return undefined;
    const rules = references.map(({ value }) => value);
    const geometry = new BarModel(data, styles, firstRow, layout, DEFAULT_CHART_LABELS);
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    const names = Array.from({ length: data.count }, (_, position) => data.xText(position));
    return {
      isTime: false,
      isHorizontal: orientation === "horizontal",
      x: [-0.5, data.count - 0.5],
      y: geometry.valueSpan(rules),
      rules,
      formatNumber: formatAxis,
      categories: { count: data.count, label: (place) => names[place] ?? "" },
      lines: () => [],
      shapes: () =>
        styles.map(({ paint, glyph }, index) => ({ paint, hatch: glyph.hatch, boxes: geometry.boxesOf(index) })),
    };
  }, [data, refused, references, styles, firstRow, layout, orientation, formatAxis]);

  return (
    <ChartView
      {...props}
      labels={{ ...labels, formatNumber: formatAxis }}
      rows={rows}
      model={model}
      content={content}
      legend={styles}
      references={references}
      {...(problem && { refusal: problem.message })}
      {...(tableSource && !refused && { tableSource })}
    />
  );
}
