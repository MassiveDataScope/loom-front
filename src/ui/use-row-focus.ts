import { useLayoutEffect, useState, type FocusEvent, type RefObject } from "react";
import type { RowSet } from "./row-set.js";
import { TableRows } from "./table-rows.js";

/**
 * Keeps which row holds the focus, in itself or in a control of its own. That row is the tab stop; and when a redraw
 * takes the focus away with it, it goes back to the same row, or to the tab stop when the row is gone.
 */
export function useRowFocus<Row>(
  tableRef: RefObject<HTMLTableElement | null>,
  rows: RowSet<Row>,
  selectedKey: string | null,
) {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const tabStop = rows.tabStop(focusedKey, selectedKey);

  // Not every browser says that a removed or moved element lost the focus, and React hears none that does.
  useLayoutEffect(() => {
    if (focusedKey === null || !tableRef.current) return;
    const table = new TableRows(tableRef.current);
    const active = document.activeElement;
    if (active !== document.body) {
      if (table.keyOf(active) !== focusedKey) setFocusedKey(table.keyOf(active) ?? null);
      return;
    }
    if (tabStop === undefined || !table.focus(tabStop)) setFocusedKey(null);
    // `rows` is new on every draw: this runs after each one.
  }, [tableRef, rows, focusedKey, tabStop]);

  function onFocus(event: FocusEvent<HTMLTableElement>): void {
    setFocusedKey(new TableRows(event.currentTarget).keyOf(event.target) ?? null);
  }

  function onBlur(event: FocusEvent<HTMLTableElement>): void {
    // A window that loses the focus keeps the element that had it.
    if (document.activeElement !== event.target) setFocusedKey(null);
  }

  return { tabStop, listeners: { onFocus, onBlur } };
}
