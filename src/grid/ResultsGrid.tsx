import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import type { TabularSource } from "../data/index.js";
import { Column, ColumnType, EmptyState, TypeBadge } from "../ui/index.js";
import { CellDetail } from "./CellDetail.js";
import { GridStatus } from "./GridStatus.js";
import { DEFAULT_GRID_LABELS, type GridLabels } from "./labels.js";
import { PlaceKeeper } from "./PlaceKeeper.js";
import { ShownStatus, type GridStatusInput } from "./shown-status.js";
import styles from "./ResultsGrid.module.css";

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
  readonly onCopyCell?: (text: string) => void;
  readonly labels?: Partial<GridLabels>;
  /** Draws its own frame (the default); false inside a container that already draws one. */
  readonly isFramed?: boolean;
  /**
   * Keeps the newest rows in view as they arrive, for a source that keeps growing. It lets go while a person has
   * scrolled back or is on a row in view, and takes up again at the end. Off by default.
   */
  readonly isFollowing?: boolean;
}

const HEADER_ROW = -1;
const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 32;
/** Row-number gutter: keeps the line under the eye while scrolling sideways through dozens of columns. */
const GUTTER_WIDTH = 68;
/** Column 0 is frozen right after the gutter: always keep it mounted regardless of horizontal scroll. */
const FROZEN_COLUMN = 0;
const DEFAULT_COLUMN_WIDTH = 160;
/** Room for a whole instant, to the millisecond. */
const TEMPORAL_COLUMN_WIDTH = 224;
const MIN_COLUMN_WIDTH = 64;
const RESIZE_STEP = 16;

interface Position {
  readonly row: number;
  readonly column: number;
}

/**
 * Keeps given indexes mounted even when virtualization would drop them: the focused index, so a
 * virtualized cell unmounting never drops focus to <body>, and (for columns) index 0, frozen in view.
 */
function keepMounted(getIndexes: () => readonly number[], count: number) {
  return (range: Range): number[] => {
    const indexes = new Set(defaultRangeExtractor(range));
    for (const index of getIndexes()) if (index >= 0 && index < count) indexes.add(index);
    return [...indexes].sort((a, b) => a - b);
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
  const snapshot = useSyncExternalStore(buffer.subscribe, buffer.getSnapshot, buffer.getSnapshot);
  const status = ShownStatus.from(hostStatus, snapshot.completeness, snapshot.error?.message);
  const fields = buffer.columns;
  const columnCount = fields.length;
  const rowCount = snapshot.rowCount;
  const firstRow = snapshot.firstRow ?? 0;
  const shownColumns = useMemo(
    () => fields.map((field) => new Column(field.name, ColumnType.parse(field.type))),
    [fields],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [focus, setFocus] = useState<Position>({ row: 0, column: 0 });
  const [detail, setDetail] = useState<(Position & { text: string }) | null>(null);
  // `focus` and `detail` store the row's place in the whole result, which stays put when older rows leave; everything
  // else counts from the oldest row held. A row that has left reads as that oldest one.
  const toHeld = ({ row, column }: Position): Position => ({
    row: row === HEADER_ROW ? row : Math.max(0, row - firstRow),
    column,
  });
  const toResult = ({ row, column }: Position): Position => ({
    row: row === HEADER_ROW ? row : firstRow + row,
    column,
  });
  const clampToResult = (position: Position): Position => ({
    row: clamp(position.row, HEADER_ROW, Math.max(rowCount - 1, HEADER_ROW)),
    column: clamp(position.column, 0, Math.max(columnCount - 1, 0)),
  });
  // A new result may be smaller than the old one: the focus actually used is always inside it,
  // otherwise no cell would be a tab stop and the grid would be unreachable by keyboard.
  const focused = clampToResult(toHeld(focus));
  const initialWidthOf = (column: number) =>
    shownColumns[column]?.type.family === "temporal" ? TEMPORAL_COLUMN_WIDTH : DEFAULT_COLUMN_WIDTH;
  const widthOf = (column: number) => widths[column] ?? initialWidthOf(column);
  const withWidth = (current: Record<number, number>, column: number, width: number) => ({
    ...current,
    [column]: Math.max(MIN_COLUMN_WIDTH, width),
  });
  const focusRef = useRef(focused);
  focusRef.current = focused;
  // Bumped on every keyboard move: returning to the *same* cell (closing the detail) must still refocus it.
  const [focusRequest, setFocusRequest] = useState(0);
  const stopResize = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stopResize.current?.(), []);

  useLayoutEffect(() => {
    setFocus({ row: 0, column: 0 });
    setDetail(null);
  }, [fields]);

  // Keyed by the place in the result, so a row keeps its DOM node, and its DOM focus, when older rows leave.
  const rowKey = useCallback((index: number) => firstRow + index, [firstRow]);
  const [, setShiftedTo] = useState(0);

  // TanStack Virtual cannot be memoized by the React Compiler, which this build does not use.
  // eslint-disable-next-line react-hooks/incompatible-library
  const rows = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: rowKey,
    overscan: 8,
    paddingStart: HEADER_HEIGHT,
    rangeExtractor: keepMounted(() => [focusRef.current.row], rowCount),
  });
  const columns = useVirtualizer({
    horizontal: true,
    count: columnCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: widthOf,
    overscan: 3,
    paddingStart: GUTTER_WIDTH,
    scrollPaddingStart: GUTTER_WIDTH,
    rangeExtractor: keepMounted(() => [focusRef.current.column, FROZEN_COLUMN], columnCount),
  });

  useLayoutEffect(() => columns.measure(), [columns, widths, shownColumns]);

  useLayoutEffect(() => {
    if (focusRequest === 0) return;
    const selector = `[data-row="${focusRef.current.row}"][data-column="${focusRef.current.column}"]`;
    scrollRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [focusRequest]);

  function moveTo(row: number, column: number): void {
    const next = clampToResult({ row, column });
    if (next.row >= 0) rows.scrollToIndex(next.row);
    columns.scrollToIndex(next.column);
    setFocus(toResult(next));
    setFocusRequest((current) => current + 1);
  }

  useImperativeHandle(ref, () => ({
    revealColumn(index) {
      if (Number.isInteger(index) && index >= 0 && index < columnCount) moveTo(HEADER_ROW, index);
    },
  }));

  // The scroll event that reports the new offset can come after the next paint, which would then show the old rows.
  function followScroll(offset: number): void {
    rows.scrollOffset = offset;
    setShiftedTo(offset);
  }

  function resize(column: number, delta: number): void {
    setWidths((current) => withWidth(current, column, (current[column] ?? initialWidthOf(column)) + delta));
  }

  function copy(text: string): void {
    onCopyCell?.(text);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const { row, column } = focusRef.current;
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? ROW_HEIGHT * 10) / ROW_HEIGHT) - 1);
    const isOnHeader = row === HEADER_ROW;

    if (isOnHeader && event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      return resize(column, event.key === "ArrowRight" ? RESIZE_STEP : -RESIZE_STEP);
    }
    if (!isOnHeader && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      event.preventDefault();
      return copy(buffer.cell(row, column).fullText());
    }
    if (!isOnHeader && event.key === "Enter") {
      event.preventDefault();
      return setDetail({ ...toResult({ row, column }), text: buffer.cell(row, column).fullText() });
    }

    const isEdgeJump = event.ctrlKey || event.metaKey;
    const targets: Record<string, Position> = {
      ArrowUp: { row: row - 1, column },
      ArrowDown: { row: row + 1, column },
      ArrowLeft: { row, column: column - 1 },
      ArrowRight: { row, column: column + 1 },
      PageUp: { row: isOnHeader ? HEADER_ROW : Math.max(0, row - page), column },
      PageDown: { row: row + page, column },
      Home: isEdgeJump ? { row: 0, column: 0 } : { row, column: 0 },
      End: isEdgeJump ? { row: rowCount - 1, column: columnCount - 1 } : { row, column: columnCount - 1 },
    };
    const target = targets[event.key];
    if (!target) return;
    event.preventDefault();
    moveTo(target.row, target.column);
  }

  function startPointerResize(column: number, startX: number): void {
    const startWidth = widthOf(column);
    const onMove = (event: PointerEvent) =>
      setWidths((current) => withWidth(current, column, startWidth + event.clientX - startX));
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      stopResize.current = undefined;
    };
    stopResize.current = stop;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  if (columnCount === 0) {
    return (
      <div className={styles.wrapper} data-framed={isFramed ? undefined : "false"}>
        <GridStatus status={status} labels={labels} />
        {status.isIdle ? <EmptyState title={labels.idleTitle} description={labels.idleDescription} /> : null}
      </div>
    );
  }

  const visibleColumns = columns.getVirtualItems();
  // The frozen column tracks the horizontal scroll offset itself: position: sticky would need
  // inset-block-start unset to avoid fighting the row's own top:0 cells (see ResultsGrid.module.css).
  const frozenColumnX = (columns.scrollOffset ?? 0) + GUTTER_WIDTH;
  const columnX = (item: { index: number; start: number }) =>
    item.index === FROZEN_COLUMN ? frozenColumnX : item.start;
  // With no data rows the header is the only place the tab stop can live.
  const tabStopRow = rowCount === 0 ? HEADER_ROW : focused.row;
  const isTabStop = (row: number, column: number) => row === tabStopRow && column === focused.column;
  const isEmptyResult = status.isEmptyAnswer(rowCount);

  return (
    <div className={styles.wrapper} data-framed={isFramed ? undefined : "false"}>
      <GridStatus status={status} labels={labels} />
      <div
        ref={scrollRef}
        role="grid"
        aria-label={labels.gridName}
        aria-rowcount={rowCount + 1}
        aria-colcount={columnCount}
        aria-busy={status.isRunning}
        className={styles.scroll}
        onKeyDown={onKeyDown}
      >
        <div className={styles.canvas} style={{ blockSize: rows.getTotalSize(), inlineSize: columns.getTotalSize() }}>
          <div
            role="row"
            aria-rowindex={1}
            className={styles.headerRow}
            style={{ blockSize: HEADER_HEIGHT, inlineSize: columns.getTotalSize() }}
          >
            <div aria-hidden="true" className={styles.gutter} style={{ inlineSize: GUTTER_WIDTH }} />
            {visibleColumns.map((item) => {
              const field = fields[item.index];
              const column = shownColumns[item.index];
              if (!field || !column) return null;
              const type = `${column.type.text}${field.isNullable ? "" : " · not null"}`;
              return (
                <div
                  key={item.key}
                  role="columnheader"
                  aria-colindex={item.index + 1}
                  aria-description={`${type}. ${labels.resizeHint}`}
                  title={type}
                  data-align={column.alignment}
                  data-family={column.type.family}
                  data-active={focused.column === item.index}
                  tabIndex={isTabStop(HEADER_ROW, item.index) ? 0 : -1}
                  data-row={HEADER_ROW}
                  data-column={item.index}
                  className={styles.headerCell}
                  style={{ inlineSize: item.size, transform: `translateX(${columnX(item)}px)` }}
                  onFocus={() => setFocus({ row: HEADER_ROW, column: item.index })}
                >
                  <TypeBadge family={column.type.family} variant="plain" />
                  <span className={styles.columnName}>{column.name}</span>
                  {renderHeaderMenu ? (
                    <span className={styles.headerMenu}>{renderHeaderMenu({ index: item.index, column })}</span>
                  ) : null}
                  <span
                    aria-hidden="true"
                    className={styles.resizeHandle}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      startPointerResize(item.index, event.clientX);
                    }}
                  />
                </div>
              );
            })}
          </div>

          {rows.getVirtualItems().map((rowItem) => (
            <div
              key={rowItem.key}
              role="row"
              aria-rowindex={rowItem.index + 2}
              data-active={focused.row === rowItem.index}
              className={styles.row}
              style={{
                blockSize: rowItem.size,
                inlineSize: columns.getTotalSize(),
                transform: `translateY(${rowItem.start}px)`,
              }}
            >
              <div aria-hidden="true" className={styles.gutter} style={{ inlineSize: GUTTER_WIDTH }}>
                {firstRow + rowItem.index + 1}
              </div>
              {visibleColumns.map((columnItem) => {
                const cell = buffer.cell(rowItem.index, columnItem.index);
                const column = shownColumns[columnItem.index];
                const isEmpty = cell.kind === "text" && cell.text === "";
                return (
                  <div
                    key={columnItem.key}
                    role="gridcell"
                    aria-colindex={columnItem.index + 1}
                    tabIndex={isTabStop(rowItem.index, columnItem.index) ? 0 : -1}
                    data-row={rowItem.index}
                    data-column={columnItem.index}
                    data-kind={isEmpty ? "empty" : cell.kind}
                    data-align={column?.alignment}
                    data-value={column?.type.family === "boolean" ? cell.text : undefined}
                    className={styles.cell}
                    style={{ inlineSize: columnItem.size, transform: `translateX(${columnX(columnItem)}px)` }}
                    onFocus={() => setFocus(toResult({ row: rowItem.index, column: columnItem.index }))}
                    onDoubleClick={() =>
                      setDetail({
                        ...toResult({ row: rowItem.index, column: columnItem.index }),
                        text: cell.fullText(),
                      })
                    }
                  >
                    {isEmpty ? '""' : cell.text}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {isEmptyResult ? <EmptyState title={labels.emptyResult} /> : null}
      {detail ? (
        <CellDetail
          column={fields[detail.column]?.name ?? ""}
          text={detail.text}
          labels={labels}
          onCopy={() => copy(detail.text)}
          onClose={() => {
            setDetail(null);
            const { row, column } = toHeld(detail);
            moveTo(row, column);
          }}
        />
      ) : null}
      <PlaceKeeper
        firstRow={firstRow}
        rowCount={rowCount}
        isFollowing={isFollowing}
        result={fields}
        scrollRef={scrollRef}
        rowHeight={ROW_HEIGHT}
        fallback={`[data-row="${focused.row}"][data-column="${focused.column}"]`}
        onScroll={followScroll}
      />
    </div>
  );
}
