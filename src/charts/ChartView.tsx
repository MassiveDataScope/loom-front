import { useCallback, useState, type ReactNode } from "react";
import type { TabularSource } from "../data/index.js";
import type { ChartModel, ChartPointer } from "./chart-model.js";
import type { ChartProps } from "./chart-props.js";
import { ChartFrame } from "./ChartFrame.js";
import { ChartMarks } from "./ChartMarks.js";
import type { PlotContent, PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import { PlotView } from "./PlotView.js";
import type { ChartSelection, ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import type { ChartSource } from "./use-chart-source.js";
import { useChartFocus } from "./use-chart-focus.js";

export interface ChartViewProps<Selection extends ChartSelection> extends Omit<ChartProps<Selection>, "labels"> {
  readonly labels: ChartLabels;
  readonly rows: ChartSource;
  /** Absent while there is nothing to explore. */
  readonly model: ChartModel<Selection> | undefined;
  /** What the model draws; absent with it. */
  readonly content: PlotContent | undefined;
  /** The series named in the legend. */
  readonly legend?: readonly SeriesStyle[];
  readonly references?: readonly ReferenceLine[];
  /** Why these rows cannot be drawn: said in place of the drawing. */
  readonly refusal?: string;
  /** What the table lists, when it is more than the rows of `source`. */
  readonly tableSource?: TabularSource;
  /** Said under the chart, such as what was left out of it. */
  readonly note?: string;
  /** Shown with the table of rows, such as what the chart made of them. */
  readonly summary?: ReactNode;
  /** What the colours of the drawing stand for, when they are not series. */
  readonly scaleKey?: ReactNode;
}

/**
 * What the plot holds from one render to another, whether it has a drawing and where that puts its values, and what a
 * pointer or a key over it does with the element it is on.
 *
 * @param drawing - What `PlotView` is given.
 */
function usePlot<Selection extends ChartSelection>(
  drawing: PlotContent | null | undefined,
  model: ChartModel<Selection> | undefined,
  focus: ReturnType<typeof useChartFocus<Selection>>,
) {
  const [hasDrawing, setHasDrawing] = useState(false);
  if (drawing !== undefined && hasDrawing !== (drawing !== null)) setHasDrawing(drawing !== null);

  const [scales, setScales] = useState<PlotScales>();
  const onScales = useCallback((next: PlotScales | undefined) => setScales(next), []);
  const pick = (pointer: ChartPointer) => (model && scales ? model.pick(pointer, scales) : undefined);
  const handlers = {
    onHover: (pointer: ChartPointer) => {
      const at = pick(pointer);
      if (at) focus.show(at, true);
      else focus.leave();
    },
    onPick: (pointer: ChartPointer) => {
      const at = pick(pointer);
      if (!at) return;
      focus.show(at, true);
      focus.select(at);
    },
    onPointerLeave: focus.leave,
    onBlur: focus.close,
    onKeyDown: focus.onKeyDown,
  };
  return { hasDrawing, scales, onScales, handlers };
}

/**
 * What a chart of any kind is made of: the props of its frame, what a pointer and a key do with it, what goes inside
 * and the reading a person has of it.
 */
export function useChartView<Selection extends ChartSelection>({
  onSelect,
  selection,
  rows,
  model,
  content,
  legend = [],
  references = [],
  ref,
  ...shown
}: Readonly<ChartViewProps<Selection>>) {
  const { label, labels, refusal } = shown;
  const { snapshot, columns, firstRow } = rows;
  const isLoading = shown.status ? shown.status.kind === "running" : snapshot.completeness === "open";
  // With nothing to draw: kept while the next rows are on their way, cleared once there will be none.
  const drawing = content ?? (isLoading && refusal === undefined ? undefined : null);
  const focus = useChartFocus({ model, columns, firstRow, labels, onSelect, selection });
  const { hasDrawing, scales, onScales, handlers } = usePlot(drawing, model, focus);

  const frame = {
    ...shown,
    references,
    snapshot,
    hasData: model !== undefined,
    hasDrawing,
    series: legend,
    announcement: focus.announcement,
  };
  const children = (
    <>
      <PlotView label={label} content={drawing} onScales={onScales} imageRef={ref} />
      <ChartMarks model={model} reading={focus} scales={scales} references={references} labels={labels} />
    </>
  );
  return { frame, handlers, children, focus, scales };
}

/** A chart of any kind: its drawing, the element being read with its detail and marks, and what surrounds them. */
export function ChartView<Selection extends ChartSelection>(props: Readonly<ChartViewProps<Selection>>) {
  const { frame, handlers, children } = useChartView(props);
  return (
    <ChartFrame {...frame} {...handlers}>
      {children}
    </ChartFrame>
  );
}
