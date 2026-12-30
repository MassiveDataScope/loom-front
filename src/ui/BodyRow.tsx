import { memo } from "react";
import styles from "./DataTable.module.css";
import { RowCheckbox } from "./RowCheckbox.js";
import type { DataTableColumn } from "./table-types.js";

export interface BodyRowProps<Row> {
  readonly row: Row;
  readonly rowKey: string;
  readonly columns: readonly DataTableColumn<Row>[];
  /** `undefined` in a table that selects nothing. */
  readonly isSelected: boolean | undefined;
  readonly tabIndex: 0 | -1 | undefined;
  /** `undefined` in a table without checkboxes. */
  readonly isChecked?: boolean;
  readonly isCheckDisabled?: boolean;
  readonly checkLabel?: string;
  /** The same function between draws. */
  readonly onToggle: (key: string) => void;
}

function Cells<Row>(props: BodyRowProps<Row>) {
  const { row, rowKey, columns, isSelected, tabIndex, isChecked, isCheckDisabled = false, checkLabel = "" } = props;
  return (
    <tr
      data-key={rowKey}
      data-checked={isChecked || undefined}
      className={styles.row}
      aria-selected={isSelected}
      tabIndex={tabIndex}
    >
      {isChecked === undefined ? null : (
        <td className={styles.check} data-check="">
          <RowCheckbox
            label={checkLabel}
            isChecked={isChecked}
            isDisabled={isCheckDisabled}
            // In a grid the row is the tab stop.
            tabIndex={isSelected === undefined ? undefined : -1}
            onChange={() => props.onToggle(rowKey)}
          />
        </td>
      )}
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
