import { useImperativeHandle, type Ref, type RefObject } from "react";
import { TableRows } from "./table-rows.js";

export interface DataTableHandle {
  /**
   * Focuses a row and brings it into view, without choosing it. In a table that only has checkboxes it focuses the
   * row's checkbox.
   *
   * @returns Whether it could: the row is in the table and, without `selection`, can be checked.
   */
  focusRow(key: string): boolean;
}

/** Gives the host what it can ask of a table. */
export function useTableHandle(
  ref: Ref<DataTableHandle> | undefined,
  tableRef: RefObject<HTMLTableElement | null>,
  isSelectable: boolean,
): void {
  useImperativeHandle(
    ref,
    () => ({
      focusRow(key) {
        if (!tableRef.current) return false;
        const rows = new TableRows(tableRef.current);
        return isSelectable ? rows.focus(key) : rows.focusCheck(key);
      },
    }),
    [tableRef, isSelectable],
  );
}
