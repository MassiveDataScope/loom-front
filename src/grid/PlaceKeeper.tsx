import { Component, type RefObject } from "react";

export interface PlaceKeeperProps {
  /** How many rows have left the front of the result. */
  readonly firstRow: number;
  /** How many rows are held. */
  readonly rowCount: number;
  /** Whether to stay at the end as rows arrive. */
  readonly isFollowing: boolean;
  /** Changes with the result, and a new result has no place to keep. */
  readonly result: unknown;
  readonly scrollRef: RefObject<HTMLElement | null>;
  readonly rowHeight: number;
  /** The cell that takes DOM focus when the one that had it is gone. */
  readonly fallback: string;
  onScroll(offset: number): void;
}

/** A browser rounds the offset, so the end can read as a pixel short. */
const END_TOLERANCE = 1;

interface Before {
  readonly offset: number;
  readonly wasAtEnd: boolean;
  readonly held: Element | null;
}

/**
 * Keeps the scroll offset and DOM focus on the same rows when rows leave the front, or the newest rows in view when
 * the grid follows them. A class, because only
 * `getSnapshotBeforeUpdate` reads the page before React removes the rows: afterwards the focused cell is gone and
 * the browser may already have clamped the offset.
 */
export class PlaceKeeper extends Component<Readonly<PlaceKeeperProps>> {
  override getSnapshotBeforeUpdate(): Before | null {
    const scroller = this.props.scrollRef.current;
    if (!scroller) return null;
    const active = scroller.ownerDocument.activeElement;
    const offset = scroller.scrollTop;
    return {
      offset,
      wasAtEnd: offset + scroller.clientHeight >= scroller.scrollHeight - END_TOLERANCE,
      held: scroller.contains(active) ? active : null,
    };
  }

  override componentDidUpdate(previous: PlaceKeeperProps, _state: unknown, before: Before | null): void {
    const { firstRow, rowCount, isFollowing, result, scrollRef, fallback, onScroll } = this.props;
    const scroller = scrollRef.current;
    const dropped = firstRow - previous.firstRow;
    const hasNewRows = dropped > 0 || rowCount > previous.rowCount;
    if (!scroller || !before || !hasNewRows || result !== previous.result) return;
    const isAtNewest = isFollowing && before.wasAtEnd && !this.isReading(before);
    const offset = isAtNewest ? scroller.scrollHeight - scroller.clientHeight : this.shifted(before.offset, dropped);
    if (offset !== before.offset) {
      scroller.scrollTop = offset;
      onScroll(offset);
    }
    if (before.held && !before.held.isConnected) {
      scroller.querySelector<HTMLElement>(fallback)?.focus({ preventScroll: true });
    }
  }

  /** The offset that shows the same rows once `dropped` have left the front. */
  private shifted(offset: number, dropped: number): number {
    return Math.max(0, offset - dropped * this.props.rowHeight);
  }

  /** Whether the row that had the focus was in view, or below it: someone may be reading it. */
  private isReading({ held, offset }: Before): boolean {
    const row = Number(held?.getAttribute("data-row") ?? -1);
    return row >= 0 && (row + 1) * this.props.rowHeight > offset;
  }

  override render(): null {
    return null;
  }
}
