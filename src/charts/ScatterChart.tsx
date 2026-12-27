import { useMemo } from "react";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import { POINT_SHAPES } from "./marks.js";
import { ScatterModel } from "./scatter-model.js";
import { ScatterRows } from "./scatter-rows.js";
import type { RowSelection } from "./series.js";
import { SeriesPalette } from "./series-palette.js";
import { TimeAxisFormat } from "./time-axis-format.js";
import { useByValue } from "./use-by-value.js";
import { useChartSource, useSeriesStyles } from "./use-chart-source.js";

export type ScatterChartProps = ChartProps<RowSelection> & {
  /** The column along x: numbers, or dates and timestamps drawn as UTC time. */
  readonly x: string;
  readonly y: string;
  /** The column that says which group each point belongs to; its text names the group. */
  readonly group?: string;
};

/** Pixels within which two points of a group read as one. */
const CELL = 3;

/** One point per row, by two measures. A row with no x or no y has none. */
export function ScatterChart({ labels: labelOverrides, x, y, group, ...props }: Readonly<ScatterChartProps>) {
  const labels = { ...DEFAULT_CHART_LABELS, ...labelOverrides };
  const { formatNumber, formatTime } = labels;
  const rows = useChartSource(props.source);
  const { snapshot, columns, firstRow } = rows;
  // `snapshot` is a dependency although it is not read here: the rows change behind `source`.
  const read = useMemo(() => {
    void snapshot;
    void columns;
    return ScatterRows.read(props.source, x, y, group);
  }, [props.source, snapshot, columns, x, y, group]);
  const series = useByValue((read?.names ?? []).map((name) => ({ column: name, label: name })));
  const styles = useByValue(
    useSeriesStyles(series).map((style) => ({
      ...style,
      glyph: { shape: POINT_SHAPES[SeriesPalette.variantOf(style)]! },
    })),
  );
  const model = useMemo(
    () => read && new ScatterModel(read.data, read.groups, styles, y, firstRow),
    [read, styles, y, firstRow],
  );

  const content = useMemo((): PlotContent | undefined => {
    if (!read || !model) return undefined;
    const { data } = read;
    const [left, right] = data.xSpan;
    const xSpan = left === right ? ([left - 1, right + 1] as const) : data.xSpan;
    const ySpan = data.valueSpan([]);
    return {
      isTime: data.isTime,
      x: xSpan,
      y: ySpan,
      rules: [],
      formatNumber,
      formatTime: formatTime ?? new TimeAxisFormat(xSpan[1] - xSpan[0]).format,
      lines: () => [],
      shapes: (size) =>
        styles.map(({ paint, glyph }, index) => ({
          paint,
          shape: glyph.shape,
          points: model.shownPoints(index, xSpan, ySpan, size, CELL),
        })),
    };
  }, [read, model, styles, formatNumber, formatTime]);

  return (
    <ChartView {...props} labels={labels} rows={rows} model={model} content={content} legend={styles} references={[]} />
  );
}
