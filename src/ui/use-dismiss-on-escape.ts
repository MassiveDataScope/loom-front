import { useEffect, type RefObject } from "react";

/** While a manual popover is open, which the browser never dismisses, Escape closes it and goes no further. */
export function useDismissOnEscape(isOpen: boolean, popover: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // The Escape is the popover's: it must not also close a dialog or a menu around it.
      event.preventDefault();
      event.stopPropagation();
      popover.current?.togglePopover(false);
    };
    // On the document: under a mouse alone, the focus may be anywhere.
    document.addEventListener("keydown", closeOnEscape, true);
    return () => document.removeEventListener("keydown", closeOnEscape, true);
  }, [isOpen, popover]);
}
