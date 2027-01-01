import { useId } from "react";
import type { SessionAccount } from "../core/index.js";
import styles from "./AccountMenu.module.css";
import { Button } from "./Button.js";
import { classNames } from "./class-names.js";
import floating from "./Floating.module.css";
import { CHEVRON_ICON, Icon } from "./Icon.js";
import { ownText } from "./own-text.js";
import { DEFAULT_ACCOUNT_MENU_LABELS, type AccountMenuLabels } from "./session-labels.js";
import { useDisclosedPopover } from "./use-disclosed-popover.js";

export interface AccountMenuProps {
  readonly account: SessionAccount;
  /** The product's readable name of a role. Only its own properties count. */
  readonly roleNames?: Readonly<Record<string, string>>;
  readonly isSigningOut?: boolean;
  readonly labels?: Partial<AccountMenuLabels> | undefined;
  onSignOut(): void;
}

/**
 * Who is signed in, with which roles, and the way out: a button that discloses a panel, for a header. Not an ARIA
 * menu, as what it discloses is mostly text to read and Tab is enough to reach the one action. The panel opens
 * towards the start from the button's end, so it belongs at the end of a header.
 */
export function AccountMenu({
  account,
  roleNames,
  isSigningOut = false,
  labels: labelOverrides,
  onSignOut,
}: Readonly<AccountMenuProps>) {
  const labels = { ...DEFAULT_ACCOUNT_MENU_LABELS, ...labelOverrides };
  const rolesId = useId();
  const { open, press, closeOnEscape, closeOnFocusLeft, triggerProps, panelProps } = useDisclosedPopover("dialog", {
    isEndAligned: true,
  });

  const name = account.name.trim() || labels.account;
  const roles = [...new Set(account.roles.map((role) => ownText(roleNames, role) ?? role).filter(Boolean))];
  const [firstRole, ...otherRoles] = roles;

  return (
    <div className={styles.account} onKeyDown={closeOnEscape} onBlur={closeOnFocusLeft}>
      <button
        {...triggerProps}
        // A disclosure, not a dialog: the button promises no popup.
        aria-haspopup={undefined}
        type="button"
        className={styles.trigger}
        onClick={(event) => {
          // Some browsers do not focus a pressed button, and Escape and the focus rules start from it.
          event.currentTarget.focus();
          press(event, open);
        }}
      >
        <span className={styles.who}>
          <span className={styles.name}>{name}</span>
          {firstRole === undefined ? null : (
            <>
              {" "}
              <span className={styles.summary}>
                <span className={styles.first}>{firstRole}</span>
                {otherRoles.length > 0 ? (
                  <>
                    {" "}
                    <span className={styles.more}>{labels.moreRoles(otherRoles.length)}</span>
                  </>
                ) : null}
              </span>
            </>
          )}
        </span>
        <Icon path={CHEVRON_ICON} className={styles.chevron} />
      </button>
      {/* Focusable, as `panelProps` makes it, so that a press on its text keeps the focus inside. */}
      <div {...panelProps} className={classNames(floating.surface, styles.panel)}>
        <p className={styles.fullName}>{name}</p>
        {roles.length > 0 ? (
          <div className={styles.roles}>
            <p id={rolesId} className={styles.heading}>
              {labels.roles}
            </p>
            <ul aria-labelledby={rolesId} className={styles.list}>
              {roles.map((role) => (
                <li key={role}>{role}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {/* Not `disabled`, which would drop the focus to the page. */}
        <Button
          aria-disabled={isSigningOut || undefined}
          className={styles.signOut}
          onClick={isSigningOut ? undefined : onSignOut}
        >
          {isSigningOut ? labels.signingOut : labels.signOut}
        </Button>
      </div>
    </div>
  );
}
