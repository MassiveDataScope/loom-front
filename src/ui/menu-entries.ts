import type { KeyboardEvent, RefObject } from "react";
import { menuIndexAfter } from "./menu-keys.js";

/** The entries of a menu on the page, and where its keys take the focus among them. */
export class MenuEntries {
  private readonly menu: RefObject<HTMLElement | null>;

  constructor(menu: RefObject<HTMLElement | null>) {
    this.menu = menu;
  }

  /** @param index - As of `Array.at`. */
  focusAt(index: number): void {
    // With no items the menu itself, where Tab and Escape still close it.
    (this.shown().at(index) ?? this.menu.current)?.focus({ preventScroll: true });
  }

  /** Moves the focus if the key asks for it. */
  moveWith(event: KeyboardEvent, labels: readonly string[]): void {
    const shown = this.shown();
    const next = menuIndexAfter(event.key, shown.indexOf(event.target as HTMLElement), labels);
    if (next === undefined) return;
    event.preventDefault();
    shown[next]?.focus();
  }

  private shown(): HTMLElement[] {
    return [...(this.menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  }
}
