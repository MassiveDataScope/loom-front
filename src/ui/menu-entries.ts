import type { KeyboardEvent, RefObject } from "react";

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

/**
 * The item a key moves to in a menu: the arrows go round both ends, Home and End to them, and a letter to the next
 * item that starts with it.
 *
 * @param current - The index of the item that has the focus.
 * @returns `undefined` for a key that moves nowhere.
 */
function menuIndexAfter(key: string, current: number, labels: readonly string[]): number | undefined {
  const count = labels.length;
  if (count === 0) return undefined;
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key.length !== 1 || key === " ") return undefined;
  const letter = key.toLocaleLowerCase();
  const fromNext = labels.map((_, offset) => (current + 1 + offset) % count);
  return fromNext.find((index) => labels[index]?.toLocaleLowerCase().startsWith(letter));
}
