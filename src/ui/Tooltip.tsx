import { cloneElement, useId, type ReactElement } from "react";
import { classNames } from "./class-names.js";
import floating from "./Floating.module.css";
import styles from "./Tooltip.module.css";
import { useAnchoredPopover } from "./use-anchored-popover.js";
import { useDismissOnEscape } from "./use-dismiss-on-escape.js";
import { useTooltipTriggers } from "./use-tooltip-triggers.js";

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
  const triggers = useTooltipTriggers(anchorRef, panelRef, id);
  useDismissOnEscape(isOpen, panelRef);

  const describedBy = classNames(children.props["aria-describedby"], id);

  return (
    // Presentation: it only hears what bubbles from the control, which is what a person operates.
    <span ref={anchorRef} role="presentation" className={styles.anchor} {...triggers}>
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
