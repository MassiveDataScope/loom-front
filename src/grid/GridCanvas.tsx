import type { ReactNode } from "react";
import type { TabularSource } from "../data/index.js";
import { HEADER_ROW } from "./grid-places.js";
import { BodyRow, HeaderRow } from "./GridRows.js";
import type { GridLabels } from "./labels.js";
import type { GridColumn } from "./ResultsGrid.js";
import type { GridCommands } from "./use-grid-commands.js";
import type { GridPlace } from "./use-grid-place.js";
import type { GridResult } from "./use-grid-result.js";
import type { GridViewport } from "./use-grid-viewport.js";
import styles from "./ResultsGrid.module.css";

export interface GridCanvasProps {
  readonly buffer: TabularSource;
  readonly result: GridResult;
  readonly place: GridPlace;
  readonly viewport: GridViewport;
  readonly labels: GridLabels;
  readonly renderHeaderMenu: ((column: GridColumn) => ReactNode) | undefined;
  readonly onKeyDown: GridCommands["onKeyDown"];
}

/** The `grid` element, sized to the whole result and listening to its keys. */
export function GridCanvas({ onKeyDown, ...content }: Readonly<GridCanvasProps>) {
  const { labels } = content;
  const { rowCount, columnCount, status } = content.result;
  const { scrollRef, rows, columns } = content.viewport;

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-label={labels.gridName}
      aria-rowcount={rowCount + 1}
      aria-colcount={columnCount}
      aria-busy={status.isRunning}
      className={styles.scroll}
      onKeyDown={onKeyDown}
    >
      <div className={styles.canvas} style={{ blockSize: rows.getTotalSize(), inlineSize: columns.getTotalSize() }}>
        <MountedCells {...content} />
      </div>
    </div>
  );
}

/** The header and the rows mounted now, laid out by the same columns. */
function MountedCells({
  buffer,
  result,
  place,
  viewport,
  labels,
  renderHeaderMenu,
}: Readonly<Omit<GridCanvasProps, "onKeyDown">>) {
  const { fields, shownColumns, rowCount, firstRow } = result;
  const { rows, columns, xOf, startPointerResize } = viewport;
  const { focused } = place;
  const layout = { shownColumns, items: columns.getVirtualItems(), xOf, inlineSize: columns.getTotalSize() };
  // With no data rows the header is the only place the tab stop can live.
  const tabStopRow = rowCount === 0 ? HEADER_ROW : focused.row;
  const tabStopColumnOf = (row: number) => (row === tabStopRow ? focused.column : undefined);

  return (
    <>
      <HeaderRow
        {...layout}
        fields={fields}
        tabStopColumn={tabStopColumnOf(HEADER_ROW)}
        activeColumn={focused.column}
        resizeHint={labels.resizeHint}
        renderHeaderMenu={renderHeaderMenu}
        onFocusColumn={(column) => place.focusOn({ row: HEADER_ROW, column })}
        onResizeStart={startPointerResize}
      />

      {rows.getVirtualItems().map((row) => (
        <BodyRow
          {...layout}
          key={row.key}
          buffer={buffer}
          row={row}
          number={firstRow + row.index + 1}
          tabStopColumn={tabStopColumnOf(row.index)}
          isActive={focused.row === row.index}
          onFocusCell={(held, column) => place.focusOn({ row: held, column })}
          onOpenCell={(held, column, text) => place.openDetail({ row: held, column }, text)}
        />
      ))}
    </>
  );
}
