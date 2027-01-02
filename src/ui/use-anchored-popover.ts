import { useLayoutEffect, useRef, useState, type ToggleEvent } from "react";
import { popoverPositionOf } from "./popover-position.js";

export interface PopoverPlacing {
  /** Lines the panel up with the anchor's end instead of its start. */
  readonly isEndAligned?: boolean;
}

/**
 * A native popover held beside its anchor. The browser owns whether it is open; this follows it, and while it is,
 * places the panel again on every scroll and resize. The position is written through `element.style`, which a strict
 * content security policy allows.
 */
export function useAnchoredPopover<Anchor extends HTMLElement, Panel extends HTMLElement>({
  isEndAligned = false,
}: PopoverPlacing = {}) {
  const anchorRef = useRef<Anchor>(null);
  const panelRef = useRef<Panel>(null);
  const [isOpen, setOpen] = useState(false);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!isOpen || !anchor || !panel) return;
    const place = () => {
      // The content's own height, not the box's: the box may already be cut short by the last placing.
      const height = panel.scrollHeight + panel.offsetHeight - panel.clientHeight;
      const position = popoverPositionOf(
        anchor.getBoundingClientRect(),
        { width: panel.offsetWidth, height },
        { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
        // Right to left, the start is the right edge and the end the left one.
        (getComputedStyle(anchor).direction === "rtl") !== isEndAligned,
      );
      panel.style.left = `${position.left}px`;
      panel.style.top = `${position.top}px`;
      panel.style.maxHeight = `${position.maxHeight}px`;
    };
    const placeUnlessOwnScroll = (event: Event) => {
      if (!panel.contains(event.target as Node)) place();
    };
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(panel);
    // In capture: a scroll does not bubble, and the anchor may sit in any scrolling box.
    window.addEventListener("scroll", placeUnlessOwnScroll, true);
    window.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", placeUnlessOwnScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [isOpen, isEndAligned]);

  // `beforetoggle` rather than `toggle`: it is not queued, so the state never lags behind a second press.
  const onBeforeToggle = (event: ToggleEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) setOpen(event.newState === "open");
  };

  return { anchorRef, panelRef, isOpen, onBeforeToggle };
}
