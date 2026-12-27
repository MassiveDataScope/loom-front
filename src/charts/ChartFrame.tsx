import { useId, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { TabularSnapshot, TabularSource } from "../data/index.js";
import { DEFAULT_GRID_LABELS } from "../grid/labels.js";
import { ShownStatus, type GridStatusInput } from "../grid/shown-status.js";
import { EmptyState, Progress } from "../ui/index.js";
import { ChartLegend } from "./ChartLegend.js";
import type { ChartPointer } from "./chart-model.js";
import { ChartTable } from "./ChartTable.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import styles from "./Chart.module.css";

export interface ChartFrameProps {
  readonly label: string;
  readonly labels: ChartLabels;
  /** Block size of the plot; the theme's own when absent. */
  readonly height?: number | undefined;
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
  /** Shown with the table of rows. */
  readonly summary: ReactNode;
  /** The canvas, its marks and its detail. */
  readonly children: ReactNode;
  onKeyDown(event: KeyboardEvent): void;
  onHover(pointer: ChartPointer): void;
  onPick(pointer: ChartPointer): void;
  onPointerLeave(): void;
  onBlur(): void;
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
  status: hostStatus,
  hasData,
  hasDrawing,
  series,
  references,
  announcement,
  note,
  summary,
  children,
  onKeyDown,
  onHover,
  onPick,
  onPointerLeave,
  onBlur,
}: Readonly<ChartFrameProps>) {
  const hintId = useId();
  const { completeness, rowCount } = snapshot;
  const host: GridStatusInput = hostStatus ?? {
    kind: completeness === "idle" ? "idle" : completeness === "open" ? "running" : "complete",
  };
  const status = ShownStatus.from(host, completeness, snapshot.error?.message);
  const notice = status.noticeText({
    ...DEFAULT_GRID_LABELS,
    incomplete: labels.incomplete,
    truncated: labels.truncated,
    overBudget: labels.overBudget,
    failed: labels.failed,
    cancelled: labels.cancelled,
  });
  // What is drawn is from before: the rows it shows have left, or are about to be replaced.
  const isStale = status.isRunning && hasDrawing && (!hasData || completeness !== "open");
  const emptyText = hasData || status.isRunning || notice !== null ? null : status.isIdle ? labels.idle : labels.empty;

  const pointerOf = (event: MouseEvent<HTMLDivElement>): ChartPointer => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  return (
    <div className={styles.chart}>
      <div
        className={styles.plot}
        style={height === undefined ? undefined : { blockSize: height }}
        role="application"
        aria-roledescription={labels.roleDescription}
        aria-label={label}
        aria-describedby={hintId}
        // A live source runs for ever: busy is only the wait for something current to look at.
        aria-busy={status.isRunning && (!hasData || isStale)}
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
          {status.isRunning && (!hasData || isStale) ? <Progress label={labels.running} /> : null}
          {notice === null ? null : (
            <div role="status" data-kind={status.kind} className={styles.notice}>
              <strong>{notice}</strong>
              {status.message ? <span> — {status.message}</span> : null}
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
      {note === undefined ? null : <p className={styles.note}>{note}</p>}
      {rowCount > 0 ? (
        <ChartTable
          label={label}
          source={source}
          status={host}
          references={references}
          labels={labels}
          summary={summary}
        />
      ) : null}
    </div>
  );
}
