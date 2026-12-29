import type { MouseEvent } from "react";
import styles from "./MenuButton.module.css";

/** An action (`onChoose`) or a destination (`href`, a real link). */
export type MenuItem = {
  readonly key: string;
  readonly label: string;
  /** For what cannot be undone. */
  readonly isDangerous?: boolean;
  /** Can be reached and does nothing. */
  readonly isDisabled?: boolean;
} & ({ readonly href: string; readonly onChoose?: never } | { readonly onChoose: () => void; readonly href?: never });

export interface MenuItemsProps {
  readonly items: readonly MenuItem[];
  onChoose(event: MouseEvent, item: MenuItem): void;
}

/** The entries of an open menu: a button for an action, a link for a destination. */
export function MenuItems({ items, onChoose }: Readonly<MenuItemsProps>) {
  return (
    <>
      {items.map((item) => {
        const itemProps = {
          role: "menuitem",
          tabIndex: -1,
          "aria-disabled": item.isDisabled || undefined,
          "data-danger": item.isDangerous || undefined,
          className: styles.item,
          onClick: (event: MouseEvent) => onChoose(event, item),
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
    </>
  );
}
