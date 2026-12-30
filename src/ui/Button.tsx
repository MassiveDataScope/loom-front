import type { AnchorHTMLAttributes, ButtonHTMLAttributes, Ref } from "react";
import styles from "./Button.module.css";
import { classNames } from "./class-names.js";

export const BUTTON_VARIANTS = ["primary", "secondary", "quiet", "danger"] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  /**
   * Its action is under way: it says it cannot be used, ignores the press and submits no form, yet keeps the focus,
   * which `disabled` would drop. A ring in its padding says so, without changing its width.
   */
  readonly isBusy?: boolean | undefined;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = "secondary", type = "button", className, isBusy, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      className={classNames(styles.button, className)}
      // Enter in a field presses the default button: cancelling the click is what keeps the form from being sent.
      {...(isBusy && { "aria-disabled": true, "data-busy": true, onClick: (event) => event.preventDefault() })}
    />
  );
}

export interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  readonly href: string;
  readonly variant?: ButtonVariant;
  readonly ref?: Ref<HTMLAnchorElement>;
}

/** A link that looks like a button: for actions that open another view, so Cmd+click and "copy link" work. */
export function ButtonLink({ variant = "secondary", className, ...rest }: ButtonLinkProps) {
  return <a {...rest} data-variant={variant} className={classNames(styles.button, styles.link, className)} />;
}
