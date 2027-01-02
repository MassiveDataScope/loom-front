import { useId, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useAnchoredPopover, type PopoverPlacing } from "./use-anchored-popover.js";

/**
 * A button and the popover it discloses, for a menu or a panel: they light dismiss natively, so a press elsewhere
 * closes them and keeps the focus where it went; Escape and the button give the focus back to the button.
 *
 * @param popup - The role of what is disclosed, for `aria-haspopup`.
 */
export function useDisclosedPopover(popup: "menu" | "dialog", placing?: PopoverPlacing) {
  const { anchorRef, panelRef, isOpen, onBeforeToggle } = useAnchoredPopover<HTMLButtonElement, HTMLDivElement>(
    placing,
  );
  const id = useId();
  const triggerId = `${id}-trigger`;
  const panelId = `${id}-panel`;

  const open = () => panelRef.current?.togglePopover(true);
  const close = () => {
    panelRef.current?.togglePopover(false);
    anchorRef.current?.focus();
  };
  /** The button's press: closes what is open, or else runs `openIt`. */
  const press = (event: MouseEvent, openIt: () => void) => {
    // The button's own popover action would toggle it a second time.
    event.preventDefault();
    if (isOpen) close();
    else openIt();
  };
  /** Closes on an Escape nothing inside has used, and keeps it from a dialog around. */
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !isOpen || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  /** Closes when another control, outside the button and the panel, takes the focus. It keeps it. */
  const closeOnFocusLeft = (event: FocusEvent) => {
    const next = event.relatedTarget;
    // Without a new control nothing took the focus: the window lost it, or a press the browser dismisses for.
    if (!next || next === anchorRef.current || panelRef.current?.contains(next)) return;
    panelRef.current?.togglePopover(false);
  };

  return {
    panelRef,
    open,
    close,
    press,
    closeOnEscape,
    closeOnFocusLeft,
    triggerProps: {
      ref: anchorRef,
      id: triggerId,
      // Makes the button the popover's invoker, which the browser leaves out of its light dismiss: without it a
      // press on the button would close the panel and the click would open it again.
      popoverTarget: panelId,
      "aria-haspopup": popup,
      "aria-expanded": isOpen,
      "aria-controls": panelId,
    },
    panelProps: { ref: panelRef, id: panelId, popover: "auto", tabIndex: -1, onBeforeToggle },
  } as const;
}
