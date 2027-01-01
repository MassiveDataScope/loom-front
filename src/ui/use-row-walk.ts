import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import type { RowChecks } from "./row-checks.js";
import type { RowSet } from "./row-set.js";
import { TableRows } from "./table-rows.js";
import type { TableSelection } from "./table-types.js";

interface RowHit<Row> {
  readonly table: TableRows;
  readonly element: HTMLTableRowElement;
  readonly key: string;
  readonly row: Row;
}

/** The pointer and the keys on the rows, heard once on the table so that no row is redrawn for a new callback. */
class RowGestures<Row> {
  constructor(
    private readonly rows: RowSet<Row>,
    private readonly selection: TableSelection<Row>,
    private readonly onPoint: (key: string) => void,
    private readonly checks: RowChecks<Row> | undefined,
  ) {}

  /** The listeners of the table. */
  get handlers() {
    return {
      onClick: (event: MouseEvent<HTMLTableElement>) => {
        const hit = this.hit(event.currentTarget, event.target);
        if (!hit) return;
        this.onPoint(hit.key);
        this.selection.onSelect(hit.row, "pointer");
      },
      onDoubleClick: (event: MouseEvent<HTMLTableElement>) => {
        const hit = this.hit(event.currentTarget, event.target);
        if (hit) this.selection.onOpen?.(hit.row);
      },
      onKeyDown: (event: KeyboardEvent<HTMLTableElement>) => this.keyDown(event),
    };
  }

  private keyDown(event: KeyboardEvent<HTMLTableElement>): void {
    const hit = this.hit(event.currentTarget, event.target);
    if (!hit || hit.element !== event.target) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const isHandled = this.check(hit, event) || this.activate(hit, event.key) || this.walk(hit, event.key);
    if (isHandled) event.preventDefault();
  }

  /** Space checks in a table with checkboxes; held down it does not flicker, and it never scrolls the page. */
  private check({ key }: RowHit<Row>, { key: press, repeat }: KeyboardEvent): boolean {
    if (press !== " " || !this.checks) return false;
    if (!repeat) this.checks.toggle(key);
    return true;
  }

  /** Enter opens, or selects when nothing opens; Space selects. */
  private activate({ row }: RowHit<Row>, press: string): boolean {
    if (press !== "Enter" && press !== " ") return false;
    if (press === "Enter" && this.selection.onOpen) this.selection.onOpen(row);
    else this.selection.onSelect(row, "keyboard");
    return true;
  }

  private walk({ table, key }: RowHit<Row>, press: string): boolean {
    const target = this.rows.move(press, key);
    if (target === undefined) return false;
    const row = this.rows.find(target);
    if (target !== key && row !== undefined && table.focus(target)) this.selection.onSelect(row, "keyboard");
    return true;
  }

  private hit(element: HTMLTableElement, target: EventTarget): RowHit<Row> | undefined {
    const table = new TableRows(element);
    const owner = table.owning(target);
    const key = owner?.dataset.key;
    const row = key === undefined ? undefined : this.rows.find(key);
    return owner && key !== undefined && row !== undefined ? { table, element: owner, key, row } : undefined;
  }
}

/**
 * Brings the selected row into view when it arrives or is selected from outside: never for a redraw, nor under the
 * pointer that chose it.
 *
 * @returns What to tell that the pointer chose a row.
 */
function useRevealedSelection(tableRef: RefObject<HTMLTableElement | null>, selectedKey: string | null) {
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

/**
 * Walks and chooses the rows of a table that selects them, keeping the selected one in sight.
 *
 * @returns The listeners of the table; none without a selection.
 */
export function useRowWalk<Row>(
  tableRef: RefObject<HTMLTableElement | null>,
  rows: RowSet<Row>,
  selection: TableSelection<Row> | undefined,
  checks: RowChecks<Row> | undefined,
) {
  const onPoint = useRevealedSelection(tableRef, selection?.selectedKey ?? null);
  return selection ? new RowGestures(rows, selection, onPoint, checks).handlers : {};
}
