import { cloneElement, useEffect, useId, useRef, type FocusEvent, type PointerEvent, type ReactElement } from "react";
import { classNames } from "./class-names.js";
import floating from "./Floating.module.css";
import styles from "./Tooltip.module.css";
import { useAnchoredPopover } from "./use-anchored-popover.js";

/** A mouse that only passes by shows nothing. */
const SHOW_DELAY_MS = 300;
/** Time for the pointer to cross the gap into the tip (WCAG 1.4.13). */
const HIDE_DELAY_MS = 100;

export interface TooltipProps {
  /** Only text: it describes the control, and does not stand for its accessible name. */
  readonly text: string;
  /** One focusable control, which must pass `aria-describedby` to its element. */
  readonly children: ReactElement<{ readonly "aria-describedby"?: string }>;
}

/**
 * A short description of a control, shown to a mouse after a short wait and to the keyboard's focus at once. Escape
 * closes it without moving the focus. A touch does not show it, so it must hold nothing a person needs.
 */
export function Tooltip({ text, children }: Readonly<TooltipProps>) {
  const { anchorRef, panelRef, isOpen, onBeforeToggle } = useAnchoredPopover<HTMLSpanElement, HTMLSpanElement>();
  const id = useId();
  const delay = useRef<number>(undefined);
  const wasPressed = useRef(false);

  /** The one element this describes. The anchor may hold more, such as a closed panel's content. */
  const describedControl = () => anchorRef.current?.querySelector(`[aria-describedby~="${id}"]`);
  const toggle = (isShown: boolean) => {
    window.clearTimeout(delay.current);
    // A control that has something open, such as a menu button, is not covered by its own tip.
    if (isShown && describedControl()?.getAttribute("aria-expanded") === "true") return;
    panelRef.current?.togglePopover(isShown);
  };
  const toggleAfter = (ms: number, isShown: boolean) => {
    window.clearTimeout(delay.current);
    delay.current = window.setTimeout(() => toggle(isShown), ms);
  };

  useEffect(() => () => window.clearTimeout(delay.current), []);
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // The Escape is the tip's: it must not also close a dialog or a menu around it.
      event.preventDefault();
      event.stopPropagation();
      panelRef.current?.togglePopover(false);
    };
    // On the document: under a mouse alone, the focus may be anywhere.
    document.addEventListener("keydown", closeOnEscape, true);
    return () => document.removeEventListener("keydown", closeOnEscape, true);
  }, [isOpen, panelRef]);

  const handlePointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== "touch") toggleAfter(SHOW_DELAY_MS, true);
  };
  const handlePointerLeave = (event: PointerEvent) => {
    // A finger leaves before the focus its press brings.
    if (event.pointerType === "touch") return;
    wasPressed.current = false;
    if (!describedControl()?.matches(":focus-visible")) toggleAfter(HIDE_DELAY_MS, false);
  };
  const handlePointerDown = (event: PointerEvent) => {
    if (panelRef.current?.contains(event.target as Node)) return;
    wasPressed.current = true;
    toggle(false);
  };
  const handleFocus = (event: FocusEvent) => {
    // Only the described control's own, coming from outside: what it opens, a menu, is in here too, and a tip that
    // came back with the focus from there would take the next Escape.
    if (event.target !== describedControl()) return;
    if (event.currentTarget.contains(event.relatedTarget)) return;
    // A press brings focus too, and some fields show their ring for it.
    if (!wasPressed.current && event.target.matches(":focus-visible")) toggle(true);
  };
  const handleBlur = () => {
    wasPressed.current = false;
    toggle(false);
  };
  const endPress = () => {
    wasPressed.current = false;
  };

  const describedBy = classNames(children.props["aria-describedby"], id);

  return (
    // Presentation: it only hears what bubbles from the control, which is what a person operates.
    <span
      ref={anchorRef}
      role="presentation"
      className={styles.anchor}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerCancel={endPress}
      onClick={endPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {cloneElement(children, { "aria-describedby": describedBy })}
      {/* Manual: showing a tip must not close an open menu or panel. */}
      <span
        ref={panelRef}
        id={id}
        role="tooltip"
        popover="manual"
        className={classNames(floating.surface, styles.tip)}
        onBeforeToggle={onBeforeToggle}
      >
        {text}
      </span>
    </span>
  );
}
