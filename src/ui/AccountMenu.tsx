import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";
import type { SessionAccount } from "../core/index.js";
import styles from "./AccountMenu.module.css";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import { ownText } from "./own-text.js";
import { DEFAULT_ACCOUNT_MENU_LABELS, type AccountMenuLabels } from "./session-labels.js";

const CHEVRON_ICON = "M4 6.5 8 10.5l4-4";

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
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  useCloseOnPressOutside(root, isOpen, () => setOpen(false));

  const name = account.name.trim() || labels.account;
  const roles = [...new Set(account.roles.map((role) => ownText(roleNames, role) ?? role).filter(Boolean))];
  const [firstRole, ...otherRoles] = roles;

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !isOpen) return;
    // The Escape is the panel's: it must not also close a dialog around it.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
  };
  const closeOnFocusLeft = (event: FocusEvent) => {
    // Without a new target nothing took the focus: a press outside is the pointer listener's to see.
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  };

  return (
    <div ref={root} className={styles.account} onKeyDown={closeOnEscape} onBlur={closeOnFocusLeft}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        className={styles.trigger}
        onClick={(event) => {
          // Some browsers do not focus a pressed button, and Escape and the focus rules start from it.
          event.currentTarget.focus();
          setOpen(!isOpen);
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
      {/* Focusable so that a press on its text keeps the focus inside. */}
      <div id={panelId} hidden={!isOpen} tabIndex={-1} className={styles.panel}>
        <p className={styles.fullName}>{name}</p>
        {roles.length > 0 ? (
          <div className={styles.roles}>
            <p id={`${panelId}-roles`} className={styles.heading}>
              {labels.roles}
            </p>
            <ul aria-labelledby={`${panelId}-roles`} className={styles.list}>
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

/** A press anywhere else in the page closes what is open. */
function useCloseOnPressOutside(root: RefObject<HTMLElement | null>, isOpen: boolean, close: () => void): void {
  useEffect(() => {
    if (!isOpen) return;
    const closeIfOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", closeIfOutside);
    return () => document.removeEventListener("pointerdown", closeIfOutside);
  }, [root, isOpen, close]);
}
