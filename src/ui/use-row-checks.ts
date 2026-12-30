import { useCallback, useLayoutEffect, useRef } from "react";
import { RowChecks } from "./row-checks.js";
import type { RowSet } from "./row-set.js";
import type { TableChecks } from "./table-types.js";

/**
 * The checks of this draw, and one function to toggle a row that stays the same between draws.
 *
 * @returns No `checks` without `tableChecks`.
 */
export function useRowChecks<Row>(tableChecks: TableChecks<Row> | undefined, rows: RowSet<Row>) {
  const checks = tableChecks && new RowChecks(tableChecks, rows);
  const latest = useRef(checks);
  useLayoutEffect(() => {
    latest.current = checks;
  });
  const toggle = useCallback((key: string) => latest.current?.toggle(key), []);
  return { checks, toggle };
}
