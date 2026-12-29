import type { HTMLAttributes, ReactNode } from "react";
import { classNames } from "./class-names.js";
import type { Destination } from "./destination.js";
import styles from "./NavigationControl.module.css";

export interface NavigationControlProps<Key> extends HTMLAttributes<HTMLElement> {
  readonly to: Key;
  /** With `hrefOf` the control is a link; with `onChoose`, a button. */
  readonly destination: Destination<Key>;
  /** Stays focusable, leads nowhere and calls nothing, so that the focus is not lost. */
  readonly isDisabled?: boolean;
  /** Given, the control is one choice among several, and says whether it is the chosen one. */
  readonly isSelected?: boolean;
  readonly children: ReactNode;
}

/** The link or button the pieces of navigation share. */
export function NavigationControl<Key>(props: NavigationControlProps<Key>) {
  const { to, destination, isDisabled = false, isSelected, className, ...rest } = props;
  const shared = {
    ...rest,
    className: classNames(styles.control, className),
    "aria-disabled": isDisabled || undefined,
  };
  const { hrefOf, onChoose } = destination;
  if (!hrefOf) {
    return (
      <button
        {...shared}
        type="button"
        aria-pressed={isSelected}
        onClick={isDisabled ? undefined : () => onChoose(to)}
      />
    );
  }
  const current = isSelected ? ("true" as const) : undefined;
  // Without an href an anchor is neither a link nor focusable, unless it says so.
  if (isDisabled) return <a {...shared} role="link" tabIndex={0} aria-current={current} />;
  return <a {...shared} href={hrefOf(to)} aria-current={current} />;
}
