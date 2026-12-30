import type { KeyboardEvent, MouseEvent } from "react";
import { MenuEntries } from "./menu-entries.js";
import type { MenuItem } from "./MenuItems.js";
import { useDisclosedPopover } from "./use-disclosed-popover.js";

/**
 * How a menu button and its menu answer a press and the keyboard, as in the ARIA menu button pattern.
 *
 * @returns The props of the button and of the menu, and what choosing an item does.
 */
export function useMenuButton(items: readonly MenuItem[]) {
  const { panelRef, open, close, press, closeOnEscape, triggerProps, panelProps } = useDisclosedPopover("menu");
  const entries = new MenuEntries(panelRef);

  const openAt = (index: number) => {
    open();
    entries.focusAt(index);
  };
  const handleTriggerKey = (event: KeyboardEvent) => {
    closeOnEscape(event);
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    openAt(event.key === "ArrowDown" ? 0 : -1);
  };
  const handleMenuKey = (event: KeyboardEvent) => {
    closeOnEscape(event);
    if (event.ctrlKey || event.metaKey) return;
    // Not prevented: the browser then moves on from the button. Safari moves between controls with Option+Tab.
    if (event.key === "Tab") close();
    if (event.altKey) return;
    // A link has no action for Space, which every menu item does.
    if (event.key === " " && event.target instanceof HTMLAnchorElement) {
      event.preventDefault();
      event.target.click();
    }
    entries.moveWith(
      event,
      items.map((item) => item.label),
    );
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

  return {
    triggerProps: {
      ...triggerProps,
      onClick: (event: MouseEvent) => press(event, () => openAt(0)),
      onKeyDown: handleTriggerKey,
    },
    panelProps: { ...panelProps, onKeyDown: handleMenuKey },
    choose,
  };
}
