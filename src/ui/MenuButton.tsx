import type { KeyboardEvent, MouseEvent } from "react";
import { Button } from "./Button.js";
import { classNames } from "./class-names.js";
import floating from "./Floating.module.css";
import { Icon } from "./Icon.js";
import { menuIndexAfter } from "./menu-keys.js";
import styles from "./MenuButton.module.css";
import { useDisclosedPopover } from "./use-disclosed-popover.js";

const CHEVRON_ICON = "M4 6.5 8 10.5l4-4";
const MORE_ICON =
  "M3 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M7.5 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M12 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0";

/** An action (`onChoose`) or a destination (`href`, a real link). */
export type MenuItem = {
  readonly key: string;
  readonly label: string;
  /** For what cannot be undone. */
  readonly isDangerous?: boolean;
  /** Can be reached and does nothing. */
  readonly isDisabled?: boolean;
} & ({ readonly href: string; readonly onChoose?: never } | { readonly onChoose: () => void; readonly href?: never });

export interface MenuButtonProps {
  /** The words of the button; with `isIconOnly`, its accessible name. */
  readonly label: string;
  readonly items: readonly MenuItem[];
  /** Draws the button as three dots. */
  readonly isIconOnly?: boolean;
  /** Of the button. */
  readonly className?: string;
  /** Of the button, as a `Tooltip` around this sets it. */
  readonly "aria-describedby"?: string;
}

/** A button that opens a menu of actions, with the keyboard of the ARIA menu button pattern. */
export function MenuButton({
  label,
  items,
  isIconOnly = false,
  className,
  "aria-describedby": describedBy,
}: Readonly<MenuButtonProps>) {
  const { panelRef, open, close, press, closeOnEscape, triggerProps, panelProps } = useDisclosedPopover("menu");

  const entries = () => [...(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  const openAt = (index: number) => {
    open();
    // With no items the menu itself, where Tab and Escape still close it.
    (entries().at(index) ?? panelRef.current)?.focus({ preventScroll: true });
  };

  const handleTriggerKey = (event: KeyboardEvent) => {
    closeOnEscape(event);
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    openAt(event.key === "ArrowDown" ? 0 : -1);
  };
  const handleMenuKey = (event: KeyboardEvent<HTMLElement>) => {
    closeOnEscape(event);
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Not prevented: the browser then moves on from the button.
    if (event.key === "Tab") close();
    // A link has no action for Space, which every menu item does.
    if (event.key === " " && event.target instanceof HTMLAnchorElement) {
      event.preventDefault();
      event.target.click();
    }
    const shown = entries();
    const next = menuIndexAfter(
      event.key,
      shown.indexOf(event.target as HTMLElement),
      items.map((item) => item.label),
    );
    if (next === undefined) return;
    event.preventDefault();
    shown[next]?.focus();
  };
  const choose = (event: MouseEvent, item: MenuItem) => {
    if (item.isDisabled) {
      event.preventDefault();
      return;
    }
    // Before the action: a dialog it opens then gives the focus back to the button.
    close();
    item.onChoose?.();
  };

  return (
    <>
      <Button
        {...triggerProps}
        aria-label={isIconOnly ? label : undefined}
        aria-describedby={describedBy}
        className={classNames(isIconOnly && styles.iconOnly, className)}
        onClick={(event) => press(event, () => openAt(0))}
        onKeyDown={handleTriggerKey}
      >
        {isIconOnly ? (
          <Icon path={MORE_ICON} />
        ) : (
          <>
            {label}
            <Icon path={CHEVRON_ICON} />
          </>
        )}
      </Button>
      <div
        {...panelProps}
        role="menu"
        aria-labelledby={triggerProps.id}
        className={classNames(floating.surface, styles.menu)}
        onKeyDown={handleMenuKey}
      >
        {items.map((item) => {
          const itemProps = {
            role: "menuitem",
            tabIndex: -1,
            "aria-disabled": item.isDisabled || undefined,
            "data-danger": item.isDangerous || undefined,
            className: styles.item,
            onClick: (event: MouseEvent) => choose(event, item),
          };
          return item.href === undefined ? (
            <button key={item.key} type="button" {...itemProps}>
              {item.label}
            </button>
          ) : (
            <a key={item.key} {...itemProps} href={item.isDisabled ? undefined : item.href}>
              {item.label}
            </a>
          );
        })}
      </div>
    </>
  );
}
