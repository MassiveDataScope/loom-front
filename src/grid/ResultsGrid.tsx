import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import {
  useCallback,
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
import { Column, ColumnType, EmptyState } from "../ui/index.js";
import { CellDetail } from "./CellDetail.js";
import { useColumnWidths } from "./column-widths.js";
import { GridPlaces, HEADER_ROW, type Position } from "./grid-places.js";
import { BodyRow, GUTTER_WIDTH, HEADER_HEIGHT, HeaderRow } from "./GridRows.js";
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

const ROW_HEIGHT = 28;
/** Column 0 is frozen right after the gutter: always keep it mounted regardless of horizontal scroll. */
const FROZEN_COLUMN = 0;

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
  const { widths, widthOf, resizeByStep, startPointerResize } = useColumnWidths(shownColumns);
  const [focus, setFocus] = useState<Position>({ row: 0, column: 0 });
  const [detail, setDetail] = useState<(Position & { text: string }) | null>(null);
  // `focus` and `detail` store the row's place in the whole result; everything else counts among the rows held.
  const places = new GridPlaces(firstRow, rowCount, columnCount);
  // A new result may be smaller than the old one: the focus actually used is always inside it,
  // otherwise no cell would be a tab stop and the grid would be unreachable by keyboard.
  const focused = places.clamp(places.toHeld(focus));
  const focusRef = useRef(focused);
  focusRef.current = focused;
  // Bumped on every keyboard move: returning to the *same* cell (closing the detail) must still refocus it.
  const [focusRequest, setFocusRequest] = useState(0);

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
    const next = places.clamp({ row, column });
    if (next.row >= 0) rows.scrollToIndex(next.row);
    columns.scrollToIndex(next.column);
    setFocus(places.toResult(next));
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

  function copy(text: string): void {
    onCopyCell?.(text);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  function openDetail(at: Position, text: string): void {
    setDetail({ ...places.toResult(at), text });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const pageRows = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? ROW_HEIGHT * 10) / ROW_HEIGHT) - 1);
    const command = places.commandFor(event, focusRef.current, pageRows);
    if (!command) return;
    event.preventDefault();
    switch (command.kind) {
      case "resize":
        return resizeByStep(command.column, command.direction);
      case "copy":
        return copy(buffer.cell(command.at.row, command.at.column).fullText());
      case "open":
        return openDetail(command.at, buffer.cell(command.at.row, command.at.column).fullText());
      case "move":
        return moveTo(command.to.row, command.to.column);
    }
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
  const xOf = (item: { index: number; start: number }) => (item.index === FROZEN_COLUMN ? frozenColumnX : item.start);
  // With no data rows the header is the only place the tab stop can live.
  const tabStopRow = rowCount === 0 ? HEADER_ROW : focused.row;
  const tabStopColumnOf = (row: number) => (row === tabStopRow ? focused.column : undefined);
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
          <HeaderRow
            fields={fields}
            shownColumns={shownColumns}
            items={visibleColumns}
            xOf={xOf}
            inlineSize={columns.getTotalSize()}
            tabStopColumn={tabStopColumnOf(HEADER_ROW)}
            activeColumn={focused.column}
            resizeHint={labels.resizeHint}
            renderHeaderMenu={renderHeaderMenu}
            onFocusColumn={(column) => setFocus({ row: HEADER_ROW, column })}
            onResizeStart={startPointerResize}
          />

          {rows.getVirtualItems().map((row) => (
            <BodyRow
              key={row.key}
              buffer={buffer}
              row={row}
              number={firstRow + row.index + 1}
              shownColumns={shownColumns}
              items={visibleColumns}
              xOf={xOf}
              inlineSize={columns.getTotalSize()}
              tabStopColumn={tabStopColumnOf(row.index)}
              isActive={focused.row === row.index}
              onFocusCell={(held, column) => setFocus(places.toResult({ row: held, column }))}
              onOpenCell={(held, column, text) => openDetail({ row: held, column }, text)}
            />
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
            const { row, column } = places.toHeld(detail);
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
