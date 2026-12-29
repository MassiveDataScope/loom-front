import { useId, type ReactNode } from "react";
import { Button } from "./Button.js";
import { classNames } from "./class-names.js";
import floating from "./Floating.module.css";
import styles from "./Popover.module.css";
import { useDisclosedPopover } from "./use-disclosed-popover.js";

export interface PopoverProps {
  /** The words of the button. */
  readonly label: string;
  /** Shown at the top of the panel and names it; without one, the button's words do. */
  readonly title?: string;
  readonly children: ReactNode;
  /** Of the button. */
  readonly className?: string;
  /** Of the button, as a `Tooltip` around this sets it. */
  readonly "aria-describedby"?: string;
}

/**
 * A button that discloses a panel with any content, as a non-modal dialog on the native `popover`. The panel takes
 * the focus when it opens; Escape and the button close it and give the focus back, and it closes when the focus
 * moves on to a control outside, so that it never covers what has it (WCAG 2.4.11).
 */
export function Popover({
  label,
  title,
  children,
  className,
  "aria-describedby": describedBy,
}: Readonly<PopoverProps>) {
  const { panelRef, open, press, closeOnEscape, closeOnFocusLeft, triggerProps, panelProps } =
    useDisclosedPopover("dialog");
  const titleId = useId();

  const openWithFocus = () => {
    open();
    panelRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <Button
        {...triggerProps}
        aria-describedby={describedBy}
        onBlur={closeOnFocusLeft}
        className={className}
        onClick={(event) => press(event, openWithFocus)}
        onKeyDown={closeOnEscape}
      >
        {label}
      </Button>
      <div
        {...panelProps}
        role="dialog"
        aria-labelledby={title === undefined ? triggerProps.id : titleId}
        className={classNames(floating.surface, styles.panel)}
        onKeyDown={closeOnEscape}
        onBlur={closeOnFocusLeft}
      >
        {title === undefined ? null : (
          <p id={titleId} className={styles.title}>
            {title}
          </p>
        )}
        {children}
      </div>
    </>
  );
}
