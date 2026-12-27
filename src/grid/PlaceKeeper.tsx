import { Component, type RefObject } from "react";

export interface PlaceKeeperProps {
  /** How many rows have left the front of the result. */
  readonly firstRow: number;
  /** Changes with the result, and a new result has no place to keep. */
  readonly result: unknown;
  readonly scrollRef: RefObject<HTMLElement | null>;
  readonly rowHeight: number;
  /** The cell that takes DOM focus when the one that had it is gone. */
  readonly fallback: string;
  onScroll(offset: number): void;
}

interface Before {
  readonly offset: number;
  readonly held: Element | null;
}

/**
 * Keeps the scroll offset and DOM focus on the same rows when rows leave the front. A class, because only
 * `getSnapshotBeforeUpdate` reads the page before React removes the rows: afterwards the focused cell is gone and
 * the browser may already have clamped the offset.
 */
export class PlaceKeeper extends Component<Readonly<PlaceKeeperProps>> {
  override getSnapshotBeforeUpdate(): Before | null {
    const scroller = this.props.scrollRef.current;
    if (!scroller) return null;
    const active = scroller.ownerDocument.activeElement;
    return { offset: scroller.scrollTop, held: scroller.contains(active) ? active : null };
  }

  override componentDidUpdate(previous: PlaceKeeperProps, _state: unknown, before: Before | null): void {
    const { firstRow, result, scrollRef, rowHeight, fallback, onScroll } = this.props;
    const scroller = scrollRef.current;
    const dropped = firstRow - previous.firstRow;
    if (!scroller || !before || dropped <= 0 || result !== previous.result) return;
    const offset = Math.max(0, before.offset - dropped * rowHeight);
    if (offset !== before.offset) {
      scroller.scrollTop = offset;
      onScroll(offset);
    }
    if (before.held && !before.held.isConnected) {
      scroller.querySelector<HTMLElement>(fallback)?.focus({ preventScroll: true });
    }
  }

  override render(): null {
    return null;
  }
}
