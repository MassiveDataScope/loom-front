import { memo } from "react";
import styles from "./DataTable.module.css";
import type { DataTableColumn } from "./table-types.js";

export interface BodyRowProps<Row> {
  readonly row: Row;
  readonly rowKey: string;
  readonly columns: readonly DataTableColumn<Row>[];
  /** `undefined` in a table that selects nothing. */
  readonly isSelected: boolean | undefined;
  readonly tabIndex: 0 | -1 | undefined;
}

function Cells<Row>({ row, rowKey, columns, isSelected, tabIndex }: BodyRowProps<Row>) {
  return (
    <tr data-key={rowKey} className={styles.row} aria-selected={isSelected} tabIndex={tabIndex}>
      {columns.map((column) => {
        const Cell = column.isRowHeader ? "th" : "td";
        return (
          <Cell
            key={column.key}
            scope={column.isRowHeader ? "row" : undefined}
            data-align={column.alignment}
            className={column.className}
          >
            {column.cell(row)}
          </Cell>
        );
      })}
    </tr>
  );
}

/** One row of data, redrawn only when it, the columns or its own state change. */
export const BodyRow = memo(Cells) as typeof Cells;
