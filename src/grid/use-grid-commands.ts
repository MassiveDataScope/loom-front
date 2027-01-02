import { useImperativeHandle, useLayoutEffect, useState, type KeyboardEvent, type Ref, type RefObject } from "react";
import type { DataColumn, TabularSource } from "../data/index.js";
import { useCopyOutcome } from "../ui/use-copy-outcome.js";
import { HEADER_ROW, mirrored, type Position } from "./grid-places.js";
import { cellSelectorOf } from "./GridRows.js";
import type { ResultsGridHandle } from "./ResultsGrid.js";
import type { GridPlace } from "./use-grid-place.js";
import type { GridViewport } from "./use-grid-viewport.js";

interface GridCommandsInput {
  readonly ref: Ref<ResultsGridHandle> | undefined;
  readonly buffer: TabularSource;
  /** A new list for each result, even in the same buffer. */
  readonly fields: readonly DataColumn[];
  readonly place: GridPlace;
  readonly viewport: GridViewport;
  readonly onCopyCell: ((text: string) => void) | undefined;
}

/** Asks for DOM focus on the active cell, once the render that shows it is on the page. */
function useCellFocus(scrollRef: RefObject<HTMLElement | null>, focusRef: RefObject<Position>) {
  // Bumped on every keyboard move: returning to the *same* cell (closing the detail) must still refocus it.
  const [focusRequest, setFocusRequest] = useState(0);

  useLayoutEffect(() => {
    if (focusRequest === 0) return;
    scrollRef.current?.querySelector<HTMLElement>(cellSelectorOf(focusRef.current))?.focus({ preventScroll: true });
  }, [focusRequest, scrollRef, focusRef]);

  return () => setFocusRequest((current) => current + 1);
}

/** What the grid does when asked, by its keys, its detail or its handle. */
export function useGridCommands({ ref, buffer, fields, place, viewport, onCopyCell }: GridCommandsInput) {
  const { places } = place;
  const requestCellFocus = useCellFocus(viewport.scrollRef, viewport.focusRef);
  const { outcome: copyOutcome, run } = useCopyOutcome(fields, async (text) => navigator.clipboard.writeText(text));

  function moveTo(to: Position): void {
    const next = places.clamp(to);
    viewport.reveal(next);
    place.focusOn(next);
    requestCellFocus();
  }

  useImperativeHandle(ref, () => ({
    revealColumn(index) {
      if (Number.isInteger(index) && index >= 0 && index < fields.length) moveTo({ row: HEADER_ROW, column: index });
    },
  }));

  function copy(text: string): void {
    onCopyCell?.(text);
    void run(text);
  }

  function closeDetail(): void {
    const { detail } = place;
    if (!detail) return;
    place.closeDetail();
    moveTo(places.toHeld(detail));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const press = viewport.isRightToLeft ? mirrored(event) : event;
    const command = places.commandFor(press, viewport.focusRef.current, viewport.pageRows());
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

  return { copy, copyOutcome, closeDetail, onKeyDown };
}

export type GridCommands = ReturnType<typeof useGridCommands>;
