import { useMemo, useSyncExternalStore } from "react";
import type { TabularSource } from "../data/index.js";
import { Column, ColumnType } from "../ui/index.js";
import { ShownStatus, type GridStatusInput } from "./shown-status.js";

/** What the source holds now, as the grid shows it. */
export function useGridResult(buffer: TabularSource, hostStatus: GridStatusInput) {
  const snapshot = useSyncExternalStore(buffer.subscribe, buffer.getSnapshot, buffer.getSnapshot);
  const status = ShownStatus.from(hostStatus, snapshot.completeness, snapshot.error?.message);
  const fields = buffer.columns;
  const shownColumns = useMemo(
    () => fields.map((field) => new Column(field.name, ColumnType.parse(field.type))),
    [fields],
  );
  return {
    status,
    fields,
    shownColumns,
    columnCount: fields.length,
    rowCount: snapshot.rowCount,
    firstRow: snapshot.firstRow ?? 0,
  };
}

export type GridResult = ReturnType<typeof useGridResult>;
