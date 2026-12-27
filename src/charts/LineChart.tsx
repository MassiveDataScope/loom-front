import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { TabularSource } from "../data/index.js";
import type { GridStatusInput } from "../grid/shown-status.js";
import { ChartDetail } from "./ChartDetail.js";
import { ChartFrame, type ChartPointer } from "./ChartFrame.js";
import type { PlotContent, PlotScales } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS, type ChartLabels } from "./labels.js";
import { PlotView } from "./PlotView.js";
import { PointReduction } from "./point-reduction.js";
import type { ChartSelection, ChartSeries, ReferenceLine } from "./series.js";
import { SeriesData } from "./series-data.js";
import { SeriesPalette } from "./series-palette.js";
import { useByValue } from "./use-by-value.js";
import { useChartFocus } from "./use-chart-focus.js";
import styles from "./Chart.module.css";

export interface LineChartProps {
  /** The rows to draw: a `JsonTable`, a `LiveTable`, a `ResultBuffer` or any other source. */
  readonly source: TabularSource;
  /** Accessible name of the chart. */
  readonly label: string;
  /** Block size of the plot, in pixels. */
  readonly height?: number;
  /** The host's view of the execution; without it, the source's own state is shown. */
  readonly status?: GridStatusInput;
  readonly labels?: Partial<ChartLabels>;
  readonly onSelect?: (selection: ChartSelection) => void;
  /** The selection to mark, typically the last one `onSelect` gave. */
  readonly selection?: ChartSelection;
  /** The column along x: numbers, or dates and timestamps drawn as UTC time. */
  readonly x: string;
  readonly series: readonly ChartSeries[];
  readonly references?: readonly ReferenceLine[];
}

const NO_REFERENCES: readonly ReferenceLine[] = [];

/** Values over x, one line per series, with a gap wherever a value is missing. */
export function LineChart({
  source,
  label,
  height,
  status,
  labels: labelOverrides,
  onSelect,
  selection,
  x,
  series: seriesProp,
  references: referencesProp = NO_REFERENCES,
}: Readonly<LineChartProps>) {
  const labels = { ...DEFAULT_CHART_LABELS, ...labelOverrides };
  const { formatNumber, formatTime } = labels;
  const series = useByValue(seriesProp);
  const references = useByValue(referencesProp);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
  const { columns } = source;
  const firstRow = snapshot.firstRow ?? 0;

  const [palette] = useState(() => new SeriesPalette());
  const styled = useMemo(() => palette.styles(series), [palette, series]);
  // `snapshot` is a dependency although it is not read here: the rows change behind `source`.
  const data = useMemo(() => {
    void snapshot;
    return columns.length === 0
      ? undefined
      : SeriesData.read(
          source,
          x,
          series.map(({ column }) => column),
        );
  }, [source, snapshot, columns, x, series]);
  const hasData = data?.hasValues === true;
  const isLoading = status ? status.kind === "running" : snapshot.completeness === "open";

  const content = useMemo((): PlotContent | null | undefined => {
    if (!data || !data.hasValues) return isLoading ? undefined : null;
    const rules = references.map(({ value }) => value);
    const xSpan = data.xSpan;
    return {
      isTime: data.isTime,
      x: xSpan,
      y: data.valueSpan(rules),
      rules,
      formatNumber,
      formatTime,
      lines: (width) => {
        const perUnit = width / (xSpan[1] - xSpan[0] || 1);
        const reduction = new PointReduction((value) => (value - xSpan[0]) * perUnit);
        return styled.map(({ paint, dash }, index) => ({
          paint,
          dash,
          points: reduction.reduce(data.pointsOf(index)),
        }));
      },
    };
  }, [data, isLoading, references, styled, formatNumber, formatTime]);
  const [hasDrawing, setHasDrawing] = useState(false);
  if (content !== undefined && hasDrawing !== (content !== null)) setHasDrawing(content !== null);

  const [scales, setScales] = useState<PlotScales>();
  const onScales = useCallback((next: PlotScales | undefined) => setScales(next), []);
  const focus = useChartFocus({
    data: hasData ? data : undefined,
    columns,
    firstRow,
    series,
    labels,
    onSelect,
    selection,
  });

  const positionAt = ({ x: pixel }: ChartPointer): number | undefined =>
    hasData && scales ? data.nearest(scales.xValueAt(pixel)) : undefined;

  /** The series whose point at that x is nearest in height; the first one when none has a value there. */
  const seriesAt = (position: number, { y }: ChartPointer): number => {
    const distances = series.map((_, index) => {
      const value = data?.valueAt(index, position) ?? null;
      return value === null || !scales ? Number.POSITIVE_INFINITY : Math.abs(scales.y(value) - y);
    });
    return Math.max(0, distances.indexOf(Math.min(...distances)));
  };

  const marker = (kind: string, index: number, position: number) => {
    const value = data?.valueAt(index, position) ?? null;
    if (value === null || !data || !scales) return null;
    return (
      <span
        key={`${kind}-${index}`}
        aria-hidden="true"
        data-marker={kind}
        className={styles.marker}
        style={{ left: scales.x(data.xAt(position)), top: scales.y(value), background: styled[index]?.paint }}
      />
    );
  };

  const { place, selected } = focus;
  // Before the first drawing is measured the point has no pixel: the box then sits at the start.
  const left = place && data && scales ? scales.x(data.xAt(place.position)) : 0;
  const side = scales && left > scales.width / 2 ? "end" : "start";

  return (
    <ChartFrame
      label={label}
      labels={labels}
      height={height}
      source={source}
      snapshot={snapshot}
      status={status}
      hasData={hasData}
      hasDrawing={hasDrawing}
      series={styled}
      references={references}
      announcement={focus.announcement}
      onKeyDown={focus.onKeyDown}
      onHover={(pointer) => {
        const position = positionAt(pointer);
        if (position !== undefined) focus.show({ position, series: seriesAt(position, pointer) });
      }}
      onPick={(pointer) => {
        const position = positionAt(pointer);
        if (position === undefined) return;
        const picked = { position, series: seriesAt(position, pointer) };
        focus.show(picked);
        focus.select(picked);
      }}
      onLeave={focus.close}
    >
      <PlotView label={label} content={content} onScales={onScales} />
      {place
        ? series.map((_, index) => marker(index === place.series ? "active" : "focus", index, place.position))
        : null}
      {selected ? marker("selected", selected.series, selected.position) : null}
      {place && data ? (
        <ChartDetail
          left={left}
          side={side}
          xName={data.xName}
          x={data.xText(place.position)}
          values={styled.map((style, index) => ({
            ...style,
            value: data.valueText(index, place.position),
            isActive: index === place.series,
          }))}
          references={references}
          labels={labels}
        />
      ) : null}
    </ChartFrame>
  );
}
