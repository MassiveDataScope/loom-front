import { useCallback, useMemo } from "react";
import type { TabularSource } from "../data/index.js";
import { BarDrawing } from "./bar-drawing.js";
import { GroupedBarModel, StackedBarModel, type BarStyle } from "./bar-model.js";
import { BarStack, type BarLayout } from "./bar-stack.js";
import { BarTableSource } from "./bar-table-source.js";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import { DEFAULT_CHART_LABELS, type ChartLabels } from "./labels.js";
import type { ChartProblem, ChartSeries, ReferenceLine, RowSelection } from "./series.js";
import { SeriesPalette } from "./series-palette.js";
import { SeriesData } from "./series-data.js";
import { useByValue } from "./use-by-value.js";
import { useProblemReport } from "./use-problem-report.js";
import { useChartSource, useSeriesStyles, useSourceRead, type ChartSource } from "./use-chart-source.js";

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

interface BarRowsOptions {
  readonly source: TabularSource;
  readonly category: string;
  readonly series: readonly ChartSeries[];
  readonly layout: BarLayout;
  readonly labels: ChartLabels;
  readonly styles: readonly BarStyle[];
  readonly onProblem: ((problem: ChartProblem) => void) | undefined;
}

/** The model of a bar chart, what its layout refuses of the rows, told to the product, and what its table lists. */
function useBarRows(rows: ChartSource, options: BarRowsOptions) {
  const { source, category, series, layout, labels, styles, onProblem } = options;
  const { total: totalName, shareColumn, formatNumber, formatShare, withShare } = labels;
  const data = useSourceRead(
    rows,
    useCallback(() => {
      const names = series.map(({ column }) => column);
      const read = SeriesData.readRows(source, category, names);
      return read?.hasValues ? read : undefined;
    }, [source, category, series]),
  );
  const refusal = useMemo(
    () => (data && layout !== "grouped" ? new BarStack(data, series.length).firstRefused() : undefined),
    [data, series, layout],
  );
  const problem = useProblemReport(
    data && refusal
      ? {
          kind: refusal.kind,
          row: data.rowAt(refusal.position),
          column: series[refusal.series]!.column,
          write: refusal.kind === "negative_in_stack" ? labels.negativeInStack : labels.totalTooLarge,
        }
      : undefined,
    rows.firstRow,
    onProblem,
  );
  const tableSource = useMemo(
    () =>
      layout === "grouped"
        ? undefined
        : new BarTableSource(source, series, layout === "percent", {
            total: totalName,
            shareColumn,
            formatNumber,
            formatShare,
          }),
    [source, series, layout, totalName, shareColumn, formatNumber, formatShare],
  );

  const model = useMemo(() => {
    if (!data || refusal) return undefined;
    if (layout === "grouped") return new GroupedBarModel(data, styles, rows.firstRow);
    return new StackedBarModel(data, styles, rows.firstRow, layout, { formatNumber, formatShare, withShare });
  }, [data, refusal, styles, rows.firstRow, layout, formatNumber, formatShare, withShare]);
  return { model, problem, tableSource: refusal ? undefined : tableSource };
}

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
  const { formatNumber, formatShare } = labels;
  // The axis and the references of shares are written as shares.
  const formatAxis = layout === "percent" ? formatShare : formatNumber;
  const series = useByValue(seriesProp);
  const references = useByValue(referencesProp);
  const rows = useChartSource(props.source);
  const lineStyles = useSeriesStyles(series, true);
  const styles = useByValue(
    lineStyles.map((style) => ({ ...style, glyph: { hatch: SeriesPalette.variantOf(style) } })),
  );
  const { model, problem, tableSource } = useBarRows(rows, {
    source: props.source,
    category,
    series,
    layout,
    labels,
    styles,
    onProblem,
  });
  const content = useMemo(
    () => model && new BarDrawing(model, { orientation, references, formatNumber: formatAxis }),
    [model, orientation, references, formatAxis],
  );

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
      {...(tableSource && { tableSource })}
    />
  );
}
