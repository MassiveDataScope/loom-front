import { useLayoutEffect, useState, type RefObject } from "react";
import type { Position } from "./grid-places.js";

/** Asks for DOM focus on the active cell, once the render that shows it is on the page. */
export function useCellFocus(scrollRef: RefObject<HTMLElement | null>, focusRef: RefObject<Position>) {
  // Bumped on every keyboard move: returning to the *same* cell (closing the detail) must still refocus it.
  const [focusRequest, setFocusRequest] = useState(0);

  useLayoutEffect(() => {
    if (focusRequest === 0) return;
    const selector = `[data-row="${focusRef.current.row}"][data-column="${focusRef.current.column}"]`;
    scrollRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [focusRequest, scrollRef, focusRef]);

  return () => setFocusRequest((current) => current + 1);
}
