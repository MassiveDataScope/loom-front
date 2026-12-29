import { useImperativeHandle, type Ref, type RefObject } from "react";
import { TableRows } from "./table-rows.js";

export interface DataTableHandle {
  /**
   * Focuses a row and brings it into view, without choosing it.
   *
   * @returns Whether it could: the table selects rows and this one is in it.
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
        if (!isSelectable || !tableRef.current) return false;
        return new TableRows(tableRef.current).focus(key);
      },
    }),
    [tableRef, isSelectable],
  );
}
