import { useImperativeHandle, type KeyboardEvent, type Ref } from "react";
import type { TabularSource } from "../data/index.js";
import { HEADER_ROW, type Position } from "./grid-places.js";
import type { ResultsGridHandle } from "./ResultsGrid.js";
import { useCellFocus } from "./use-cell-focus.js";
import type { GridPlace } from "./use-grid-place.js";
import type { GridViewport } from "./use-grid-viewport.js";

interface GridCommandsInput {
  readonly ref: Ref<ResultsGridHandle> | undefined;
  readonly buffer: TabularSource;
  readonly columnCount: number;
  readonly place: GridPlace;
  readonly viewport: GridViewport;
  readonly onCopyCell: ((text: string) => void) | undefined;
}

/** What the grid does when asked, by its keys, its detail or its handle. */
export function useGridCommands({ ref, buffer, columnCount, place, viewport, onCopyCell }: GridCommandsInput) {
  const { places } = place;
  const requestCellFocus = useCellFocus(viewport.scrollRef, viewport.focusRef);

  function moveTo(to: Position): void {
    const next = places.clamp(to);
    viewport.reveal(next);
    place.focusOn(next);
    requestCellFocus();
  }

  useImperativeHandle(ref, () => ({
    revealColumn(index) {
      if (Number.isInteger(index) && index >= 0 && index < columnCount) moveTo({ row: HEADER_ROW, column: index });
    },
  }));

  function copy(text: string): void {
    onCopyCell?.(text);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  function closeDetail(): void {
    const { detail } = place;
    if (!detail) return;
    place.closeDetail();
    moveTo(places.toHeld(detail));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const command = places.commandFor(event, viewport.focusRef.current, viewport.pageRows());
    if (!command) return;
    event.preventDefault();
    switch (command.kind) {
      case "resize":
        return viewport.resizeByStep(command.column, command.direction);
      case "copy":
        return copy(buffer.cell(command.at.row, command.at.column).fullText());
      case "open":
        return place.openDetail(command.at, buffer.cell(command.at.row, command.at.column).fullText());
      case "move":
        return moveTo(command.to);
    }
  }

  return { copy, closeDetail, onKeyDown };
}

export type GridCommands = ReturnType<typeof useGridCommands>;
