import type { VirtualItem } from "@tanstack/react-virtual";
import type { ReactNode } from "react";
import type { DataColumn, TabularSource } from "../data/index.js";
import { TypeBadge, type Column } from "../ui/index.js";
import { titleOf } from "../data/tabular-source.js";
import { HEADER_ROW, type Position } from "./grid-places.js";
import type { GridColumn } from "./ResultsGrid.js";
import styles from "./ResultsGrid.module.css";

export const ROW_HEIGHT = 28;
export const HEADER_HEIGHT = 32;
/** Row-number gutter: keeps the line under the eye while scrolling sideways through dozens of columns. */
export const GUTTER_WIDTH = 68;

/** Finds the cell, of the header or of a row, that says it is at a place. */
export const cellSelectorOf = ({ row, column }: Position) => `[data-row="${row}"][data-column="${column}"]`;

/** What the header and every row lay their cells out by. */
interface RowLayout {
  readonly shownColumns: readonly Column[];
  /** The columns mounted now. */
  readonly items: readonly VirtualItem[];
  /** Where a column is drawn, across. */
  readonly xOf: (item: VirtualItem) => number;
  readonly inlineSize: number;
  /** The column whose cell in this row is the grid's tab stop, when it is this row. */
  readonly tabStopColumn: number | undefined;
}

export interface HeaderRowProps extends RowLayout {
  readonly fields: readonly DataColumn[];
  readonly activeColumn: number;
  readonly resizeHint: string;
  readonly renderHeaderMenu: ((column: GridColumn) => ReactNode) | undefined;
  onFocusColumn(column: number): void;
  onResizeStart(column: number, startX: number): void;
}

export function HeaderRow({
  fields,
  shownColumns,
  items,
  xOf,
  inlineSize,
  tabStopColumn,
  activeColumn,
  resizeHint,
  renderHeaderMenu,
  onFocusColumn,
  onResizeStart,
}: Readonly<HeaderRowProps>) {
  return (
    <div role="row" aria-rowindex={1} className={styles.headerRow} style={{ blockSize: HEADER_HEIGHT, inlineSize }}>
      <div aria-hidden="true" className={styles.gutter} style={{ inlineSize: GUTTER_WIDTH }} />
      {items.map((item) => {
        const field = fields[item.index];
        const column = shownColumns[item.index];
        if (!field || !column) return null;
        const type = `${column.type.text}${field.isNullable ? "" : " · not null"}`;
        return (
          <div
            key={item.key}
            role="columnheader"
            aria-colindex={item.index + 1}
            aria-description={`${type}. ${resizeHint}`}
            title={type}
            data-align={column.alignment}
            data-family={column.type.family}
            data-active={activeColumn === item.index}
            tabIndex={tabStopColumn === item.index ? 0 : -1}
            data-row={HEADER_ROW}
            data-column={item.index}
            className={styles.headerCell}
            style={{ inlineSize: item.size, transform: `translateX(${xOf(item)}px)` }}
            onFocus={() => onFocusColumn(item.index)}
          >
            <TypeBadge family={column.type.family} variant="plain" />
            <span className={styles.columnName}>{titleOf(field)}</span>
            {renderHeaderMenu ? (
              <span className={styles.headerMenu}>{renderHeaderMenu({ index: item.index, column })}</span>
            ) : null}
            <span
              aria-hidden="true"
              className={styles.resizeHandle}
              onPointerDown={(event) => {
                event.preventDefault();
                onResizeStart(item.index, event.clientX);
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

export interface BodyRowProps extends RowLayout {
  readonly buffer: TabularSource;
  /** Its place among the rows held, and down the canvas. */
  readonly row: VirtualItem;
  /** Its number in the whole result, counted from 1. */
  readonly number: number;
  readonly isActive: boolean;
  onFocusCell(row: number, column: number): void;
  /** Asks for the whole value of a cell. */
  onOpenCell(row: number, column: number, text: string): void;
}

export function BodyRow({
  buffer,
  row,
  number,
  shownColumns,
  items,
  xOf,
  inlineSize,
  tabStopColumn,
  isActive,
  onFocusCell,
  onOpenCell,
}: Readonly<BodyRowProps>) {
  return (
    <div
      role="row"
      aria-rowindex={row.index + 2}
      data-active={isActive}
      className={styles.row}
      style={{ blockSize: row.size, inlineSize, transform: `translateY(${row.start}px)` }}
    >
      <div aria-hidden="true" className={styles.gutter} style={{ inlineSize: GUTTER_WIDTH }}>
        {number}
      </div>
      {items.map((item) => {
        const cell = buffer.cell(row.index, item.index);
        const column = shownColumns[item.index];
        const isEmpty = cell.kind === "text" && cell.text === "";
        return (
          <div
            key={item.key}
            role="gridcell"
            aria-colindex={item.index + 1}
            tabIndex={tabStopColumn === item.index ? 0 : -1}
            data-row={row.index}
            data-column={item.index}
            data-kind={isEmpty ? "empty" : cell.kind}
            data-align={column?.alignment}
            data-value={column?.type.family === "boolean" ? cell.text : undefined}
            className={styles.cell}
            style={{ inlineSize: item.size, transform: `translateX(${xOf(item)}px)` }}
            onFocus={() => onFocusCell(row.index, item.index)}
            onDoubleClick={() => onOpenCell(row.index, item.index, cell.fullText())}
          >
            {isEmpty ? '""' : cell.text}
          </div>
        );
      })}
    </div>
  );
}
