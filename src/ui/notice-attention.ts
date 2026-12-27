import type { NoticeCenter } from "../core/index.js";

interface FocusHandoff {
  /** The notice that had the focus, or null when the region itself had it. */
  readonly noticeId: string | null;
  /** Where the focus was before it entered the region, or null when it came from nowhere: the start of the page. */
  readonly origin: HTMLElement | null;
}

/** Where the focus was in a region that unmounted while it had it, kept for the region that takes its centre over. */
const FOCUS_HANDOFFS = new WeakMap<NoticeCenter, FocusHandoff>();

interface Held<Element> {
  readonly current: Element | null;
}

/**
 * The pointer and the focus of the person on one region: they hold the time of the notices in the region's name,
 * and the focus is never left on the start of the page when what had it goes.
 */
export class NoticeAttention {
  private focusOrigin: HTMLElement | null = null;
  private lostFocusId: string | null = null;
  private hoveredId: string | null = null;
  private drawnIds: readonly string[] = [];

  constructor(
    private readonly center: NoticeCenter,
    private readonly holder: object,
    private readonly section: Held<HTMLElement>,
    private readonly list: Held<HTMLOListElement>,
  ) {}

  /** For a region that left with no other to take over: the focus it had goes back to where it came from. */
  static returnAbandoned(center: NoticeCenter): void {
    const handoff = FOCUS_HANDOFFS.get(center);
    // A region that takes over picks the handoff up when it draws; with none, it must not wait for a later one.
    if (handoff === undefined || center.getSnapshot().regionOwner !== null) return;
    FOCUS_HANDOFFS.delete(center);
    if (handoff.origin?.isConnected) handoff.origin.focus();
  }

  pointerOver(target: Node): void {
    const place = Array.from(this.list.current?.children ?? []).findIndex((item) => item.contains(target));
    const noticeId = this.drawnIds[place];
    if (noticeId === undefined) return;
    this.center.pause("pointer", this.holder);
    this.hoveredId = noticeId;
  }

  pointerLeft(): void {
    this.hoveredId = null;
    this.center.resume("pointer", this.holder);
  }

  focusEntered(region: Node, from: EventTarget | null): void {
    this.center.pause("focus", this.holder);
    if (from instanceof HTMLElement && !region.contains(from)) this.focusOrigin = from;
  }

  focusLeft(region: Node, from: EventTarget, to: EventTarget | null): void {
    if (region.contains(to as Node | null)) return;
    this.center.resume("focus", this.holder);
    // A window that loses the focus leaves it on the element; anything else is the person going elsewhere for good.
    if (document.activeElement !== from) this.focusOrigin = null;
  }

  /** A field, so that it stays the same between renders: a notice reports through it as it leaves with the focus. */
  readonly noticeRemovedWithFocus = (noticeId: string): void => {
    this.lostFocusId = noticeId;
  };

  /** One path for every way a notice leaves under the pointer or the focus: closed, withdrawn or expired. */
  noticesDrawn(noticeIds: readonly string[]): void {
    const previousIds = this.drawnIds;
    this.drawnIds = noticeIds;
    // No pointer leaves a notice that is removed under it, so nothing else would lift this pause.
    if (this.hoveredId !== null && !noticeIds.includes(this.hoveredId)) this.pointerLeft();
    const lostId = this.lostFocusId;
    this.lostFocusId = null;
    if (lostId !== null) this.moveFocusFrom(previousIds.indexOf(lostId));
  }

  /** Takes the focus a region that unmounted left for this one. */
  takeOver(): void {
    const handoff = FOCUS_HANDOFFS.get(this.center);
    if (handoff === undefined) return;
    FOCUS_HANDOFFS.delete(this.center);
    this.focusOrigin = handoff.origin;
    const place = handoff.noticeId === null ? -1 : this.drawnIds.indexOf(handoff.noticeId);
    const sameNotice = this.list.current?.children[place];
    const fallback = handoff.origin?.isConnected ? handoff.origin : this.section.current;
    (sameNotice instanceof HTMLElement ? sameNotice : fallback)?.focus();
  }

  /**
   * Call once the region is in the page. The answer leaves the focus for a successor, and must be called before
   * React takes the region out, while the focus is still in it: the elements are read now for that reason.
   */
  handOffOnLeaving(): () => void {
    const landmark = this.section.current;
    const items = this.list.current;
    return () => {
      if (!landmark?.contains(document.activeElement)) return;
      const place = Array.from(items?.children ?? []).findIndex((item) => item.contains(document.activeElement));
      FOCUS_HANDOFFS.set(this.center, { noticeId: this.drawnIds[place] ?? null, origin: this.focusOrigin });
    };
  }

  /** Lifts what the pointer and the focus held. */
  release(): void {
    this.center.resume("pointer", this.holder);
    this.center.resume("focus", this.holder);
  }

  /** The notice now in the place of the one that left, else back where the focus came from, else the region. */
  private moveFocusFrom(place: number): void {
    const items = Array.from(this.list.current?.children ?? []);
    const successor = items[Math.min(place, items.length - 1)];
    if (successor instanceof HTMLElement) {
      successor.focus();
      return;
    }
    const origin = this.focusOrigin;
    this.focusOrigin = null;
    (origin?.isConnected ? origin : this.section.current)?.focus();
    // Removing the focused element may fire no blur at all, so nothing else would lift this pause.
    if (!this.section.current?.contains(document.activeElement)) this.center.resume("focus", this.holder);
  }
}
