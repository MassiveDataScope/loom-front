import { useCallback, useMemo } from "react";
import type { ChartProps } from "./chart-props.js";
import { ChartView } from "./ChartView.js";
import { useChartLabels } from "./labels.js";
import type { ChartProblem, ChartState, RowSelection } from "./series.js";
import { StateLooks } from "./state-looks.js";
import { TileKey } from "./TileKey.js";
import { TimelineDrawing } from "./timeline-drawing.js";
import { TimelineLayout } from "./timeline-layout.js";
import { TimelineModel } from "./timeline-model.js";
import { TimelineRows } from "./timeline-rows.js";
import { useByValue } from "./use-by-value.js";
import { useProblemReport } from "./use-problem-report.js";
import { useChartSource, useSourceRead } from "./use-chart-source.js";

export type StateTimelineProps = ChartProps<RowSelection> & {
  /** The column that names the lane of a span; lanes go in the order of their first row. */
  readonly lane: string;
  /** The columns with the instants a span starts and ends at. A null end means it is still running. */
  readonly start: string;
  readonly end: string;
  /** The column with the state of a span. */
  readonly state: string;
  /** The states there are. One the rows hold and this does not is drawn neutral, under its own name. */
  readonly states: readonly ChartState[];
  /**
   * The current instant, where running spans are drawn to. The chart keeps no clock: give it again to move them on.
   * Without it they are drawn to the latest instant the rows hold, and no duration is said of them.
   */
  readonly now?: number | Date;
  /** Told once of rows that cannot be drawn; the rest of the rows are drawn. */
  readonly onProblem?: (problem: ChartProblem) => void;
};

/** What state each thing was in over time, one lane for each. */
export function StateTimeline({
  labels: labelOverrides,
  lane,
  start,
  end,
  state,
  states: statesProp,
  now,
  onProblem,
  ...props
}: Readonly<StateTimelineProps>) {
  const labels = useChartLabels(labelOverrides);
  const source = useChartSource(props.source);
  const { firstRow } = source;
  const rows = useSourceRead(
    source,
    useCallback(
      () => TimelineRows.read(props.source, { lane, start, end, state }),
      [props.source, lane, start, end, state],
    ),
  );
  useProblemReport(
    rows?.firstInverted === undefined
      ? undefined
      : {
          kind: "end_before_start",
          row: rows.firstInverted,
          column: end,
          write: (row, column) => labels.endsBeforeStart(row, column),
        },
    firstRow,
    onProblem,
  );

  const states = useByValue(statesProp);
  const { noData, formatNumber, formatTime } = labels;
  const looks = useMemo(() => new StateLooks(states, noData), [states, noData]);
  const instant = now === undefined ? undefined : Number(now);
  const layout = useMemo(
    () => (rows && rows.spans.length > 0 ? TimelineLayout.of(rows, instant) : undefined),
    [rows, instant],
  );
  const model = useMemo(() => {
    const hasNow = instant !== undefined;
    return rows && layout ? new TimelineModel({ rows, layout, looks, labels, firstRow, hasNow }) : undefined;
  }, [rows, layout, looks, labels, firstRow, instant]);
  const content = useMemo(
    () => (rows && layout ? new TimelineDrawing(rows, layout, looks, { formatNumber, formatTime }) : undefined),
    [rows, layout, looks, formatNumber, formatTime],
  );
  const present = rows && layout ? rows.spans.map((span) => span.state) : undefined;
  const notes = [
    rows && rows.inverted > 0 ? labels.endBeforeStartRows(rows.inverted) : undefined,
    rows && rows.excluded > 0 ? labels.timelineLeftOut(rows.excluded) : undefined,
  ].filter(Boolean);

  return (
    <ChartView
      {...props}
      labels={{ ...labels, keyboardHint: labels.timelineKeyboardHint }}
      rows={source}
      model={model}
      content={content}
      legend={[]}
      references={[]}
      scaleKey={present && <TileKey name={labels.legend} entries={looks.key(present)} />}
      note={notes.length > 0 ? notes.join(". ") : undefined}
    />
  );
}
