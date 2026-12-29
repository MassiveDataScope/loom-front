import { useRef, type ReactNode, type Ref } from "react";
import { BodyRow } from "./BodyRow.js";
import { classNames } from "./class-names.js";
import styles from "./DataTable.module.css";
import { RowSet } from "./row-set.js";
import { TableHead } from "./TableHead.js";
import type { DataTableColumn, DataTableGroup, TableSelection, TableSorting } from "./table-types.js";
import { useTableHandle, type DataTableHandle } from "./use-table-handle.js";
import { useRowFocus } from "./use-row-focus.js";
import { useRowWalk } from "./use-row-walk.js";

type TableName =
  { readonly label: string; readonly labelledBy?: never } | { readonly labelledBy: string; readonly label?: never };

type TableContent<Row> =
  | { readonly rows: readonly Row[]; readonly groups?: never }
  | { readonly groups: readonly DataTableGroup<Row>[]; readonly rows?: never };

export type DataTableProps<Row> = TableName &
  TableContent<Row> & {
    /** Keep the same array between draws, and `rows` too, so that selecting redraws only two rows. */
    readonly columns: readonly DataTableColumn<Row>[];
    /** What tells a row from the others. Repeated keys are not checked. */
    readonly rowKey: (row: Row) => string;
    /** With it the table is a grid whose rows are selected; without it, a plain table. */
    readonly selection?: TableSelection<Row>;
    readonly sorting?: TableSorting;
    /** Shown over all the columns when there is no row. Give it once the answer has arrived, not while loading. */
    readonly empty?: ReactNode;
    /** Put on the frame that scrolls: give it a height for the header to stay at its top. */
    readonly className?: string;
    readonly ref?: Ref<DataTableHandle>;
  };

interface TableSection<Row> {
  readonly key: string;
  readonly heading?: DataTableGroup<Row>["heading"];
  readonly rows: readonly Row[];
}

interface TableBodyProps<Row> {
  readonly section: TableSection<Row>;
  readonly isGrouped: boolean;
  readonly columns: readonly DataTableColumn<Row>[];
  readonly rowKey: (row: Row) => string;
  /** `undefined` in a table that selects nothing. */
  readonly selectedKey: string | null | undefined;
  readonly tabStop: string | undefined;
}

function TableBody<Row>({ section, isGrouped, columns, rowKey, selectedKey, tabStop }: TableBodyProps<Row>) {
  const isSelectable = selectedKey !== undefined;
  return (
    <tbody>
      {isGrouped ? (
        <tr className={styles.group}>
          <th scope="rowgroup" colSpan={columns.length}>
            {section.heading}
          </th>
        </tr>
      ) : null}
      {section.rows.map((row) => {
        const key = rowKey(row);
        return (
          <BodyRow
            key={key}
            row={row}
            rowKey={key}
            columns={columns}
            isSelected={isSelectable ? key === selectedKey : undefined}
            tabIndex={isSelectable ? (key === tabStop ? 0 : -1) : undefined}
          />
        );
      })}
    </tbody>
  );
}

interface EmptyBodyProps {
  readonly isEmpty: boolean;
  readonly colSpan: number;
  readonly children: ReactNode;
}

/** The one cell of a table without rows; none when there are rows or nothing to say. */
function EmptyBody({ isEmpty, colSpan, children }: EmptyBodyProps) {
  if (!isEmpty || children === undefined || children === null || typeof children === "boolean") return null;
  return (
    <tbody>
      <tr>
        <td colSpan={colSpan}>
          <div className={styles.empty}>{children}</div>
        </td>
      </tr>
    </tbody>
  );
}

/** A table of rows, plain or in groups; with `selection`, a grid with one tab stop walked with the arrows. */
export function DataTable<Row>(props: DataTableProps<Row>) {
  const { columns, rowKey, selection, sorting, groups, label, labelledBy, className, ref } = props;
  const tableRef = useRef<HTMLTableElement>(null);
  const sections: readonly TableSection<Row>[] = groups ?? [{ key: "", rows: props.rows }];
  const rows = new RowSet(sections, rowKey);
  const isSelectable = selection !== undefined;
  const selectedKey = selection?.selectedKey;
  const focus = useRowFocus(tableRef, rows, selectedKey ?? null);
  const listeners = useRowWalk(tableRef, rows, selection);

  useTableHandle(ref, tableRef, isSelectable);

  const hasSortButtons = sorting !== undefined && columns.some((column) => column.isSortable);
  const hasFocusInside = (isSelectable && focus.tabStop !== undefined) || hasSortButtons;
  const name = { "aria-label": label, "aria-labelledby": labelledBy };
  // A frame with nothing to focus inside has to take the focus itself, or the keyboard cannot scroll it.
  const reachableFrame = hasFocusInside ? {} : { role: "region", tabIndex: 0, ...name };

  return (
    <div {...reachableFrame} className={classNames(styles.frame, className)}>
      <table
        ref={tableRef}
        role={isSelectable ? "grid" : undefined}
        className={styles.table}
        {...name}
        {...listeners}
        {...(isSelectable ? focus.listeners : {})}
      >
        <TableHead columns={columns} sorting={sorting} />
        {sections.map((section) => (
          <TableBody
            key={section.key}
            section={section}
            isGrouped={groups !== undefined}
            columns={columns}
            rowKey={rowKey}
            selectedKey={selectedKey}
            tabStop={focus.tabStop}
          />
        ))}
        <EmptyBody isEmpty={rows.isEmpty} colSpan={columns.length}>
          {props.empty}
        </EmptyBody>
      </table>
    </div>
  );
}
