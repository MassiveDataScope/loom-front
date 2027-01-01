import { useEffect, useRef, type FocusEvent, type PointerEvent, type RefObject } from "react";

/** A mouse that only passes by shows nothing. */
const SHOW_DELAY_MS = 300;
/** Time for the pointer to cross the gap into the tip (WCAG 1.4.13). */
const HIDE_DELAY_MS = 100;

/**
 * Shows and hides a tip, at once or after a while; the latest order wins.
 *
 * @param control - Gives the element the tip describes.
 */
function useTipVisibility(tip: RefObject<HTMLElement | null>, control: () => Element | null | undefined) {
  const delay = useRef<number>(undefined);

  const toggle = (isShown: boolean) => {
    window.clearTimeout(delay.current);
    // A control that has something open, such as a menu button, is not covered by its own tip.
    if (isShown && control()?.getAttribute("aria-expanded") === "true") return;
    tip.current?.togglePopover(isShown);
  };
  const toggleAfter = (ms: number, isShown: boolean) => {
    window.clearTimeout(delay.current);
    delay.current = window.setTimeout(() => toggle(isShown), ms);
  };

  useEffect(() => () => window.clearTimeout(delay.current), []);

  return { toggle, toggleAfter };
}

/**
 * What a mouse, a press and the keyboard's focus ask of a tip: the event handlers of the element around its control.
 *
 * @param id - Of the tip, which the described control names in its `aria-describedby`.
 */
export function useTooltipTriggers(
  anchor: RefObject<HTMLElement | null>,
  tip: RefObject<HTMLElement | null>,
  id: string,
) {
  const wasPressed = useRef(false);
  /** The one element the tip describes. The anchor may hold more, such as a closed panel's content. */
  const describedControl = () => anchor.current?.querySelector(`[aria-describedby~="${id}"]`);
  const { toggle, toggleAfter } = useTipVisibility(tip, describedControl);

  const endPress = () => {
    wasPressed.current = false;
  };

  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== "touch") toggleAfter(SHOW_DELAY_MS, true);
    },
    onPointerLeave: (event: PointerEvent) => {
      // A finger leaves before the focus its press brings.
      if (event.pointerType === "touch") return;
      endPress();
      if (!describedControl()?.matches(":focus-visible")) toggleAfter(HIDE_DELAY_MS, false);
    },
    onPointerDown: (event: PointerEvent) => {
      if (tip.current?.contains(event.target as Node)) return;
      wasPressed.current = true;
      toggle(false);
    },
    onPointerCancel: endPress,
    onClick: endPress,
    onFocus: (event: FocusEvent) => {
      // Only the described control's own, coming from outside: what it opens, a menu, is in here too, and a tip that
      // came back with the focus from there would take the next Escape.
      if (event.target !== describedControl()) return;
      if (event.currentTarget.contains(event.relatedTarget)) return;
      // A press brings focus too, and some fields show their ring for it.
      if (!wasPressed.current && event.target.matches(":focus-visible")) toggle(true);
    },
    onBlur: () => {
      endPress();
      toggle(false);
    },
  };
}
