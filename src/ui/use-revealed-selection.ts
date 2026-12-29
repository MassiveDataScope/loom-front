import { useLayoutEffect, useRef, type RefObject } from "react";
import { TableRows } from "./table-rows.js";

/**
 * Brings the selected row into view when it arrives or is selected from outside: never for a redraw, nor under the
 * pointer that chose it.
 *
 * @returns What to tell that the pointer chose a row.
 */
export function useRevealedSelection(tableRef: RefObject<HTMLTableElement | null>, selectedKey: string | null) {
  const seenRef = useRef<string | null>(null);
  const pointedRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!tableRef.current) return;
    const table = new TableRows(tableRef.current);
    const row = selectedKey === null ? undefined : table.find(selectedKey);
    const shown = row ? selectedKey : null;
    if (shown === seenRef.current) return;
    seenRef.current = shown;
    if (row && shown !== pointedRef.current) table.reveal(row);
    pointedRef.current = null;
  });
  return (key: string) => {
    if (key !== selectedKey) pointedRef.current = key;
  };
}
