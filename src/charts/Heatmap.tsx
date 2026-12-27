import { useCallback, useMemo, useState } from "react";
import { CellMarks } from "./cell-marks.js";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import { HeatDrawing } from "./heat-drawing.js";
import { HeatGrid } from "./heat-grid.js";
import { HeatModel } from "./heat-model.js";
import { HeatScale } from "./heat-scale.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import type { ChartProblem, RowSelection } from "./series.js";
import { TileKey } from "./TileKey.js";
import { useProblemReport } from "./use-problem-report.js";
import { useChartSource, useSourceRead } from "./use-chart-source.js";

export type HeatmapProps = ChartProps<RowSelection> & {
  /** The column whose values name the columns of the grid, in the order of their first row. */
  readonly x: string;
  /** The column whose values name its rows, the first on top. */
  readonly y: string;
  /** The column with the value of a cell. The rows come already aggregated: one for each cell at most. */
  readonly value: string;
  /** Told once of rows that cannot be drawn, which the chart also says on screen. */
  readonly onProblem?: (problem: ChartProblem) => void;
};

/** How much there is in each cell of two categories, in one hue from less to more. */
export function Heatmap({ labels: labelOverrides, x, y, value, onProblem, ...props }: Readonly<HeatmapProps>) {
  const labels = useMemo(() => ({ ...DEFAULT_CHART_LABELS, ...labelOverrides }), [labelOverrides]);
  const rows = useChartSource(props.source);
  const grid = useSourceRead(
    rows,
    useCallback(() => HeatGrid.read(props.source, x, y, value), [props.source, x, y, value]),
  );
  const problem = ((): ChartProblem | undefined => {
    if (!grid?.problem) return undefined;
    const { kind } = grid.problem;
    const row = rows.firstRow + grid.problem.row;
    const write = kind === "repeated_cell" ? labels.repeatedCell : labels.tooManyCells;
    return { kind, row, column: x, message: write(row, x) };
  })();
  useProblemReport(problem, onProblem);

  const drawable = grid && !grid.problem && grid.hasCells ? grid : undefined;
  const scale = useMemo(() => drawable && new HeatScale(drawable.span), [drawable]);
  const [marks] = useState(() => new CellMarks());
  const model = drawable && scale ? new HeatModel(drawable, scale, marks, labels) : undefined;
  const content = useMemo(
    () => (drawable && scale ? HeatDrawing.of(drawable, scale, labels) : undefined),
    [drawable, scale, labels],
  );

  return (
    <ChartView
      {...props}
      labels={{ ...labels, keyboardHint: labels.gridKeyboardHint }}
      rows={rows}
      model={model}
      content={content}
      legend={[]}
      references={[]}
      scaleKey={scale && <TileKey name={labels.scale} entries={scale.key(labels)} />}
      {...(problem && { refusal: problem.message })}
      note={drawable && drawable.excluded > 0 ? labels.leftOutOfGrid(drawable.excluded) : undefined}
    />
  );
}
