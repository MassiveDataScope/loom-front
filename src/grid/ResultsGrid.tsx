import type { ReactNode, Ref } from "react";
import type { TabularSource } from "../data/index.js";
import { EmptyState, type Column } from "../ui/index.js";
import { CellDetail } from "./CellDetail.js";
import { GridCanvas } from "./GridCanvas.js";
import { GridFrame } from "./GridFrame.js";
import { cellSelectorOf, ROW_HEIGHT } from "./GridRows.js";
import { DEFAULT_GRID_LABELS, type GridLabels } from "./labels.js";
import { PlaceKeeper } from "./PlaceKeeper.js";
import type { GridStatusInput } from "./shown-status.js";
import { useGridCommands } from "./use-grid-commands.js";
import { useGridPlace } from "./use-grid-place.js";
import { useGridResult } from "./use-grid-result.js";
import { useGridViewport } from "./use-grid-viewport.js";

/** A column of the grid: its position and what it is. */
export interface GridColumn {
  readonly index: number;
  readonly column: Column;
}

export interface ResultsGridHandle {
  /** Scrolls a column into view and focuses its header. Out-of-range indexes are ignored. */
  revealColumn(index: number): void;
}

export interface ResultsGridProps {
  readonly ref?: Ref<ResultsGridHandle>;
  /** The rows to show: a `ResultBuffer`, a `JsonTable` or any other source. */
  readonly buffer: TabularSource;
  readonly status: GridStatusInput;
  /** Extra content for each header, typically a menu. The grid does not know what it does. */
  readonly renderHeaderMenu?: (column: GridColumn) => ReactNode;
  /** Told of each copy a person asks for, before it is made; the grid itself says whether it could be. */
  readonly onCopyCell?: (text: string) => void;
  readonly labels?: Partial<GridLabels> | undefined;
  /** Draws its own frame (the default); false inside a container that already draws one. */
  readonly isFramed?: boolean;
  /**
   * Keeps the newest rows in view as they arrive, for a source that keeps growing. It lets go while a person has
   * scrolled back or is on a row in view, and takes up again at the end. Off by default.
   */
  readonly isFollowing?: boolean;
}

/**
 * Virtualized view over a `TabularSource`: only visible cells are formatted or
 * mounted. It never sorts or filters, because the rows may be a partial result
 * and any local order would pass for a global one.
 */
export function ResultsGrid({
  ref,
  buffer,
  status: hostStatus,
  renderHeaderMenu,
  onCopyCell,
  labels: labelOverrides,
  isFramed = true,
  isFollowing = false,
}: ResultsGridProps) {
  const labels = { ...DEFAULT_GRID_LABELS, ...labelOverrides };
  const result = useGridResult(buffer, hostStatus);
  const { status, fields, rowCount, columnCount, firstRow } = result;
  const place = useGridPlace(result);
  const viewport = useGridViewport(result, place.focused);
  const commands = useGridCommands({ ref, buffer, columnCount, place, viewport, onCopyCell });
  const frame = { isFramed, status, copyOutcome: commands.copyOutcome, labels };

  if (columnCount === 0) {
    return (
      <GridFrame {...frame}>
        {status.isIdle ? <EmptyState title={labels.idleTitle} description={labels.idleDescription} /> : null}
      </GridFrame>
    );
  }

  return (
    <GridFrame {...frame}>
      <GridCanvas
        buffer={buffer}
        result={result}
        place={place}
        viewport={viewport}
        labels={labels}
        renderHeaderMenu={renderHeaderMenu}
        onKeyDown={commands.onKeyDown}
      />
      {status.isEmptyAnswer(rowCount) ? <EmptyState title={labels.emptyResult} /> : null}
      {place.detail ? <CellDetail fields={fields} detail={place.detail} labels={labels} commands={commands} /> : null}
      <PlaceKeeper
        firstRow={firstRow}
        rowCount={rowCount}
        isFollowing={isFollowing}
        result={fields}
        scrollRef={viewport.scrollRef}
        rowHeight={ROW_HEIGHT}
        fallback={cellSelectorOf(place.focused)}
        onScroll={viewport.followScroll}
      />
    </GridFrame>
  );
}
