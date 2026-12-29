import { useId, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { TabularSnapshot, TabularSource } from "../data/index.js";
import type { GridStatusInput } from "../grid/shown-status.js";
import { EmptyState, Progress } from "../ui/index.js";
import { ChartLegend } from "./ChartLegend.js";
import type { ChartPointer } from "./chart-model.js";
import { FrameState } from "./frame-state.js";
import { ChartTable } from "./ChartTable.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import styles from "./Chart.module.css";

export interface ChartFrameProps {
  readonly label: string;
  readonly labels: ChartLabels;
  /** Block size of the plot; the theme's own when absent. */
  readonly height?: number;
  readonly source: TabularSource;
  readonly snapshot: TabularSnapshot;
  readonly status: GridStatusInput | undefined;
  /** Whether there is anything drawn to explore. */
  readonly hasData: boolean;
  /** Whether a drawing from before is still in place. */
  readonly hasDrawing: boolean;
  readonly series: readonly SeriesStyle[];
  readonly references: readonly ReferenceLine[];
  readonly announcement: string;
  readonly note: string | undefined;
  readonly refusal: string | undefined;
  /** What the table lists, when it is more than the rows of `source`. */
  readonly tableSource: TabularSource | undefined;
  /** Shown with the table of rows. */
  readonly summary: ReactNode;
  /** What the colours of the drawing stand for, when they are not series. */
  readonly scaleKey: ReactNode;
  /** The canvas, its marks and its detail. */
  readonly children: ReactNode;
  onKeyDown(event: KeyboardEvent): void;
  onHover(pointer: ChartPointer): void;
  onPick(pointer: ChartPointer): void;
  onPointerLeave(): void;
  onBlur(): void;
}

/** Said under the chart, and carried by its picture. */
function ChartNote({ text }: Readonly<{ text: string | undefined }>) {
  return text === undefined ? null : (
    <p className={styles.note} data-picture="note">
      {text}
    </p>
  );
}

/**
 * What every chart has around its drawing: one tab stop named by the label, the state of the source, the legend, the
 * announcement and the table of the same rows.
 */
export function ChartFrame({
  label,
  labels,
  height,
  source,
  snapshot,
  status,
  hasData,
  hasDrawing,
  series,
  references,
  announcement,
  note,
  refusal,
  tableSource,
  summary,
  scaleKey,
  children,
  onKeyDown,
  onHover,
  onPick,
  onPointerLeave,
  onBlur,
}: Readonly<ChartFrameProps>) {
  const hintId = useId();
  const state = new FrameState({ snapshot, status, labels, hasData, hasDrawing, refusal });
  const { notice, emptyText, isStale, isBusy } = state;

  const pointerOf = (event: MouseEvent<HTMLDivElement>): ChartPointer => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  return (
    <div className={styles.chart} data-chart={state.loadingText}>
      <div
        className={styles.plot}
        style={height === undefined ? undefined : { blockSize: height }}
        role="application"
        aria-roledescription={labels.roleDescription}
        aria-label={label}
        aria-describedby={hintId}
        aria-busy={isBusy}
        tabIndex={hasData ? 0 : -1}
        data-stale={isStale}
        onKeyDown={onKeyDown}
        onPointerMove={(event: PointerEvent<HTMLDivElement>) => {
          // A finger that moves is scrolling the page, not reading.
          if (event.pointerType !== "touch") onHover(pointerOf(event));
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") onPointerLeave();
        }}
        onClick={(event) => onPick(pointerOf(event))}
        onBlur={onBlur}
      >
        {children}
        <div className={styles.overlay}>
          {isBusy ? <Progress label={labels.running} /> : null}
          {notice === null ? null : (
            <div role="status" data-kind={state.kind} data-picture="notice" className={styles.notice}>
              <strong>{notice}</strong>
              {state.message ? <span> — {state.message}</span> : null}
            </div>
          )}
          {emptyText === null ? null : <EmptyState title={emptyText} />}
        </div>
      </div>
      <span id={hintId} className="nt-sr-only">
        {labels.keyboardHint}
      </span>
      <span className="nt-sr-only" aria-live="polite" data-testid="chart-announcement">
        {announcement}
      </span>
      <ChartLegend series={series} references={references} labels={labels} />
      {scaleKey}
      <ChartNote text={note} />
      {snapshot.rowCount > 0 ? (
        <ChartTable
          label={label}
          source={tableSource ?? source}
          status={state.host}
          references={references}
          labels={labels}
          summary={summary}
        />
      ) : null}
    </div>
  );
}
