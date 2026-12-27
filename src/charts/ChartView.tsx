import { useCallback, useState, type ReactNode } from "react";
import type { TabularSource } from "../data/index.js";
import type { ChartModel, ChartPointer, ChartSpot } from "./chart-model.js";
import type { ChartProps } from "./chart-props.js";
import { ChartDetail } from "./ChartDetail.js";
import { DetailAnchor } from "./detail-anchor.js";
import { ChartFrame } from "./ChartFrame.js";
import type { PlotContent, PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import { PlotView } from "./PlotView.js";
import type { ChartSelection, ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import type { ChartSource } from "./use-chart-source.js";
import { useChartFocus } from "./use-chart-focus.js";
import styles from "./Chart.module.css";

export interface ChartViewProps<Selection extends ChartSelection> extends Omit<ChartProps<Selection>, "labels"> {
  readonly labels: ChartLabels;
  readonly rows: ChartSource;
  /** Absent while there is nothing to explore. */
  readonly model: ChartModel<Selection> | undefined;
  /** What the model draws; absent with it. */
  readonly content: PlotContent | undefined;
  /** The series named in the legend. */
  readonly legend: readonly SeriesStyle[];
  readonly references: readonly ReferenceLine[];
  /** Why these rows cannot be drawn: said in place of the drawing. */
  readonly refusal?: string;
  /** What the table lists, when it is more than the rows of `source`. */
  readonly tableSource?: TabularSource;
  /** Said under the chart, such as what was left out of it. */
  readonly note?: string;
  /** Shown with the table of rows, such as what the chart made of them. */
  readonly summary?: ReactNode;
}

/** A chart of any kind: its drawing, the element being read with its detail and marks, and what surrounds them. */
export function ChartView<Selection extends ChartSelection>({
  source,
  label,
  height,
  status,
  labels,
  onSelect,
  selection,
  rows,
  model,
  content,
  legend,
  references,
  refusal,
  tableSource,
  note,
  summary,
}: Readonly<ChartViewProps<Selection>>) {
  const { snapshot, columns, firstRow } = rows;
  const isLoading = status ? status.kind === "running" : snapshot.completeness === "open";
  // With nothing to draw: kept while the next rows are on their way, cleared once there will be none.
  const drawing = content ?? (isLoading && refusal === undefined ? undefined : null);
  const [hasDrawing, setHasDrawing] = useState(false);
  if (drawing !== undefined && hasDrawing !== (drawing !== null)) setHasDrawing(drawing !== null);

  const [scales, setScales] = useState<PlotScales>();
  const onScales = useCallback((next: PlotScales | undefined) => setScales(next), []);
  const focus = useChartFocus({ model, columns, firstRow, labels, onSelect, selection });
  const { place, selected } = focus;

  const pick = (pointer: ChartPointer) => (model && scales ? model.pick(pointer, scales) : undefined);

  const marker = (kind: string, { x, y, paint, series }: ChartSpot) => {
    if (y === null || !scales) return null;
    const [left, top] = scales.horizontal ? [scales.y(y), scales.x(x)] : [scales.x(x), scales.y(y)];
    return (
      <span
        key={`${kind}-${series}`}
        aria-hidden="true"
        data-marker={kind}
        className={styles.marker}
        style={{ left, top, background: paint }}
      />
    );
  };

  const anchor = place && model && scales ? DetailAnchor.of(model.spot(place), scales) : DetailAnchor.UNMEASURED;

  return (
    <ChartFrame
      label={label}
      labels={labels}
      height={height}
      source={source}
      snapshot={snapshot}
      status={status}
      hasData={model !== undefined}
      hasDrawing={hasDrawing}
      series={legend}
      references={references}
      announcement={focus.announcement}
      refusal={refusal}
      tableSource={tableSource}
      note={note}
      summary={summary}
      onKeyDown={focus.onKeyDown}
      onHover={(pointer) => {
        const at = pick(pointer);
        if (at) focus.show(at, true);
        else focus.leave();
      }}
      onPick={(pointer) => {
        const at = pick(pointer);
        if (!at) return;
        focus.show(at, true);
        focus.select(at);
      }}
      onPointerLeave={focus.leave}
      onBlur={focus.close}
    >
      <PlotView label={label} content={drawing} onScales={onScales} />
      {place && model
        ? model.spots(place).map((spot) => marker(spot.series === place.series ? "active" : "focus", spot))
        : null}
      {selected && model ? marker("selected", model.spot(selected)) : null}
      {place && model ? (
        <ChartDetail anchor={anchor} content={model.detail(place)} references={references} labels={labels} />
      ) : null}
    </ChartFrame>
  );
}
