import { useEffect, useRef, type RefObject } from "react";

/**
 * Shows and hides a tip, at once or after a while; the latest order wins.
 *
 * @param control - Gives the element the tip describes.
 */
export function useTipVisibility(tip: RefObject<HTMLElement | null>, control: () => Element | null | undefined) {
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
