import styles from "./DataTable.module.css";
import type { DataTableColumn, TableSorting } from "./table-types.js";

export interface TableHeadProps<Row> {
  readonly columns: readonly DataTableColumn<Row>[];
  readonly sorting: TableSorting | undefined;
}

/** The column headers; the sortable ones hold the button that asks for their order. */
export function TableHead<Row>({ columns, sorting }: TableHeadProps<Row>) {
  return (
    <thead>
      <tr>
        {columns.map((column) => {
          const direction = sorting?.current?.column === column.key ? sorting.current.direction : undefined;
          const next = direction === "ascending" ? "descending" : "ascending";
          return (
            <th
              key={column.key}
              scope="col"
              aria-sort={direction}
              data-align={column.alignment}
              className={column.className}
            >
              {column.isSortable && sorting ? (
                <button
                  type="button"
                  className={styles.sort}
                  onClick={() => sorting.onSort({ column: column.key, direction: next })}
                >
                  {column.header}
                  <span aria-hidden="true" className={styles.arrow} />
                </button>
              ) : (
                column.header
              )}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}
