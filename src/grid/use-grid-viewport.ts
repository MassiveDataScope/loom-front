import { defaultRangeExtractor, useVirtualizer, type Range, type VirtualItem } from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useColumnWidths } from "./column-widths.js";
import type { Position } from "./grid-places.js";
import { GUTTER_WIDTH, HEADER_HEIGHT } from "./GridRows.js";
import type { GridResult } from "./use-grid-result.js";

export const ROW_HEIGHT = 28;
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

/** The scrolled window over the result: what is mounted, where it is drawn and how to bring a place into it. */
export function useGridViewport({ shownColumns, rowCount, columnCount, firstRow }: GridResult, focused: Position) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // Read later by the range extractors, the keyboard and the focus request.
  const focusRef = useRef(focused);
  focusRef.current = focused;
  const { widths, widthOf, resizeByStep, startPointerResize } = useColumnWidths(shownColumns);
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

  /** Scrolls a place into view. The header row is always in view. */
  function reveal({ row, column }: Position): void {
    if (row >= 0) rows.scrollToIndex(row);
    columns.scrollToIndex(column);
  }

  /** How many rows a page key passes. */
  function pageRows(): number {
    return Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? ROW_HEIGHT * 10) / ROW_HEIGHT) - 1);
  }

  // The scroll event that reports the new offset can come after the next paint, which would then show the old rows.
  function followScroll(offset: number): void {
    rows.scrollOffset = offset;
    setShiftedTo(offset);
  }

  // The frozen column tracks the horizontal scroll offset itself: position: sticky would need
  // inset-block-start unset to avoid fighting the row's own top:0 cells (see ResultsGrid.module.css).
  function xOf(item: VirtualItem): number {
    return item.index === FROZEN_COLUMN ? (columns.scrollOffset ?? 0) + GUTTER_WIDTH : item.start;
  }

  return { scrollRef, focusRef, rows, columns, xOf, reveal, pageRows, followScroll, resizeByStep, startPointerResize };
}

export type GridViewport = ReturnType<typeof useGridViewport>;
