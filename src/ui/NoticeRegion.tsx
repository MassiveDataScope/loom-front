import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent } from "react";
import type { Notice, NoticeCenter, ShownNotice } from "../core/index.js";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import styles from "./NoticeRegion.module.css";
import { DEFAULT_NOTICE_ICONS, NOTICE_CLOSE_ICON } from "./notice-icons.js";
import { DEFAULT_NOTICE_LABELS, type NoticeLabels } from "./notice-labels.js";

interface FocusHandoff {
  /** The notice that had the focus, or null when the region itself had it. */
  readonly noticeId: string | null;
  /** Where the focus was before it entered the region. */
  readonly origin: HTMLElement | null;
}

/** Where the focus was in a region that unmounted while it had it, kept for the region that takes its centre over. */
const FOCUS_HANDOFFS = new WeakMap<NoticeCenter, FocusHandoff>();

export interface NoticeRegionProps {
  /**
   * The queue this region shows. One region per centre: a second one on the same centre draws nothing while the
   * first is mounted, and takes over when it unmounts.
   */
  readonly center: NoticeCenter;
  readonly labels?: Partial<NoticeLabels>;
  /**
   * The key that takes the focus to the latest notice from anywhere in the page, a value of `KeyboardEvent.key`.
   * The region says it in its accessible name. `F8` unless given.
   */
  readonly hotkey?: string;
  /**
   * Test seam only: answers whether a modal dialog is open, for an environment that cannot match `dialog:modal`.
   */
  readonly modalDetector?: () => boolean;
}

/**
 * The landmark that shows a centre's notices and announces each one once: errors ahead of what assistive
 * technology is reading, the rest when it pauses. Mount it once, before the first notice. A notice never
 * takes the focus.
 *
 * It holds the time of the notices while the pointer or the focus is on it, while the page is hidden and while
 * a modal dialog is open, and only ever lifts the pauses it put itself. Under a modal dialog everything outside
 * it is inert, so a notice that arrives then waits: it is shown and announced when the dialog closes.
 *
 * The hotkey takes the focus to the latest notice, and Escape closes the one that has it. When the notice under
 * the focus goes away, whoever took it, the focus moves to the notice that takes its place, or back to where it
 * was before it entered the region, or to the region itself; never to the start of the page. A region that
 * unmounts with the focus inside hands it to the one that takes over, or back to where it was.
 */
export function NoticeRegion({ center, labels: labelOverrides, hotkey = "F8", modalDetector }: NoticeRegionProps) {
  const { visible, regionOwner } = useSyncExternalStore(center.subscribe, center.getSnapshot, center.getSnapshot);
  const [claimant] = useState(() => ({}));

  useEffect(() => {
    const release = center.claimRegion(claimant);
    return () => {
      release();
      const handoff = FOCUS_HANDOFFS.get(center);
      // A region that takes over picks the handoff up when it draws; with none, it must not wait for a later one.
      if (handoff === undefined || center.getSnapshot().regionOwner !== null) return;
      FOCUS_HANDOFFS.delete(center);
      if (handoff.origin?.isConnected) handoff.origin.focus();
    };
  }, [center, claimant]);

  if (regionOwner !== claimant) return null;
  const labels = { ...DEFAULT_NOTICE_LABELS, ...labelOverrides };
  return <NoticeLandmark center={center} holder={claimant} visible={visible} labels={labels} hotkey={hotkey} modalDetector={modalDetector} />;
}

interface NoticeLandmarkProps {
  readonly center: NoticeCenter;
  /** Who the region is to the centre: its pauses are held in this name, so it only ever lifts its own. */
  readonly holder: object;
  readonly visible: readonly ShownNotice[];
  readonly labels: NoticeLabels;
  readonly hotkey: string;
  readonly modalDetector: (() => boolean) | undefined;
}

/** What the region that owns the centre draws. Only the owner watches the page, so two regions never pause for each other. */
function NoticeLandmark({ center, holder, visible, labels, hotkey, modalDetector }: NoticeLandmarkProps) {
  const section = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const focusOrigin = useRef<HTMLElement | null>(null);
  const focusedId = useRef<string | null>(null);
  const drawnIds = useRef<readonly string[]>([]);
  const isModalOpen = useModalDialogOpen(modalDetector);
  const [shownWithoutModal, setShownWithoutModal] = useState<readonly ShownNotice[]>([]);
  // Kept during render, not in an effect: the render that first sees a notice must already know whether to hold it back.
  if (!isModalOpen && shownWithoutModal !== visible) setShownWithoutModal(visible);
  /** Recomputed only when the notices change or a modal dialog opens or closes, so the announcer sees a stable list. */
  const drawn = useMemo(
    () => (isModalOpen ? visible.filter((shown) => shownWithoutModal.includes(shown)) : visible),
    [visible, isModalOpen, shownWithoutModal],
  );

  // A layout effect: the pause starts in the commit that sees the dialog, before a timer can expire what is held back.
  useLayoutEffect(() => {
    if (!isModalOpen) return;
    center.pause("modal", holder);
    return () => center.resume("modal", holder);
  }, [center, holder, isModalOpen]);
  useHiddenPause(center, holder);
  useEffect(
    () => () => {
      center.resume("pointer", holder);
      center.resume("focus", holder);
    },
    [center, holder],
  );

  useEffect(() => {
    const focusLatest = (event: globalThis.KeyboardEvent) => {
      const latest = list.current?.lastElementChild;
      if (event.key !== hotkey || !(latest instanceof HTMLElement)) return;
      event.preventDefault();
      latest.focus();
    };
    document.addEventListener("keydown", focusLatest);
    return () => document.removeEventListener("keydown", focusLatest);
  }, [hotkey]);

  // One path for every way a notice leaves under the focus: the person closes it, the product withdraws it, it expires.
  useEffect(() => {
    const previousIds = drawnIds.current;
    drawnIds.current = drawn.map((shown) => shown.notice.id);
    const lostId = focusedId.current;
    if (lostId === null || drawnIds.current.includes(lostId)) return;
    focusedId.current = null;
    const items = Array.from(list.current?.children ?? []);
    const successor = items[Math.min(previousIds.indexOf(lostId), items.length - 1)];
    const fallback = focusOrigin.current?.isConnected ? focusOrigin.current : section.current;
    (successor instanceof HTMLElement ? successor : fallback)?.focus();
    // Removing the focused element may fire no blur at all, so nothing else would lift this pause.
    if (!section.current?.contains(document.activeElement)) center.resume("focus", holder);
  }, [drawn, center, holder]);

  useEffect(() => {
    const handoff = FOCUS_HANDOFFS.get(center);
    if (handoff === undefined) return;
    FOCUS_HANDOFFS.delete(center);
    focusOrigin.current = handoff.origin;
    const place = handoff.noticeId === null ? -1 : drawnIds.current.indexOf(handoff.noticeId);
    const sameNotice = list.current?.children[place];
    const fallback = handoff.origin?.isConnected ? handoff.origin : section.current;
    (sameNotice instanceof HTMLElement ? sameNotice : fallback)?.focus();
  }, [center]);

  useLayoutEffect(() => {
    const landmark = section.current;
    // The cleanup of a layout effect runs before React takes the section out of the page, while the focus is still in it.
    return () => {
      if (!landmark?.contains(document.activeElement)) return;
      FOCUS_HANDOFFS.set(center, { noticeId: focusedId.current, origin: focusOrigin.current });
    };
  }, [center]);

  const handleFocus = (event: FocusEvent<HTMLElement>) => {
    center.pause("focus", holder);
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) focusOrigin.current = from;
  };
  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const to = event.relatedTarget;
    if (event.currentTarget.contains(to)) return;
    center.resume("focus", holder);
    // Only a real destination forgets the notice: a blur to nowhere may be its own removal, which still needs the focus moved.
    if (to !== null) focusedId.current = null;
  };
  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label={`${labels.region} (${hotkey})`}
      className={styles.region}
      onPointerEnter={() => center.pause("pointer", holder)}
      onPointerLeave={() => center.resume("pointer", holder)}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <LiveAnnouncer visible={drawn} labels={labels} />
      <ol ref={list} className={styles.list}>
        {drawn.map(({ notice }) => (
          <NoticeItem
            key={notice.id}
            notice={notice}
            labels={labels}
            onFocus={() => {
              focusedId.current = notice.id;
            }}
            onDismiss={() => center.dismiss(notice.id)}
          />
        ))}
      </ol>
    </section>
  );
}

/** Pauses the centre in the holder's name while the page is hidden: a notice nobody can see must not expire. */
function useHiddenPause(center: NoticeCenter, holder: object): void {
  useEffect(() => {
    const pauseWhileHidden = () => {
      if (document.hidden) center.pause("hidden", holder);
      else center.resume("hidden", holder);
    };
    pauseWhileHidden();
    document.addEventListener("visibilitychange", pauseWhileHidden);
    return () => {
      document.removeEventListener("visibilitychange", pauseWhileHidden);
      center.resume("hidden", holder);
    };
  }, [center, holder]);
}

/**
 * Whether a modal dialog is open anywhere in the page, read while rendering: a notice raised in the same task
 * that opens the dialog is then never drawn under it.
 */
function useModalDialogOpen(modalDetector: (() => boolean) | undefined): boolean {
  /** Never recomputed: a new function would make React subscribe again on every render. */
  const subscribe = useCallback((onChange: () => void) => {
    // A dialog becomes modal without an event of its own: its `open` attribute changes, or it enters or leaves the page.
    const observer = new MutationObserver(onChange);
    observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ["open"] });
    return () => observer.disconnect();
  }, []);
  return useSyncExternalStore(subscribe, modalDetector ?? (() => document.querySelector("dialog:modal") !== null), () => false);
}

interface LiveAnnouncerProps {
  readonly visible: readonly ShownNotice[];
  readonly labels: NoticeLabels;
}

/**
 * The two live regions, apart from the visible list so its controls are never read aloud. They are in the page
 * before their text, as assistive technology only announces a change to a region it already watches. A notice
 * that is dismissed leaves them, so it is not read after it has gone.
 */
function LiveAnnouncer({ visible, labels }: LiveAnnouncerProps) {
  const announcedRevisions = useRef<ReadonlyMap<string, number>>(new Map());
  const [latestBatch, setLatestBatch] = useState<readonly ShownNotice[]>([]);

  useEffect(() => {
    const unannounced = visible.filter((shown) => announcedRevisions.current.get(shown.notice.id) !== shown.revision);
    announcedRevisions.current = new Map(visible.map((shown) => [shown.notice.id, shown.revision]));
    if (unannounced.length > 0) setLatestBatch(unannounced);
  }, [visible]);

  const announcing = latestBatch.filter((shown) => visible.includes(shown));
  const paragraphOf = ({ notice, revision }: ShownNotice) => (
    <p key={`${notice.id}:${revision}`}>{labels.announce(labels.tones[notice.tone], notice.title, notice.detail)}</p>
  );
  return (
    <>
      <div role="status" className="nt-sr-only">
        {announcing.filter((shown) => !shown.notice.isUrgent).map(paragraphOf)}
      </div>
      <div role="alert" className="nt-sr-only">
        {announcing.filter((shown) => shown.notice.isUrgent).map(paragraphOf)}
      </div>
    </>
  );
}

interface NoticeItemProps {
  readonly notice: Notice;
  readonly labels: NoticeLabels;
  /** Called when the focus enters the notice or moves inside it. */
  onFocus(): void;
  onDismiss(): void;
}

function NoticeItem({ notice, labels, onFocus, onDismiss }: NoticeItemProps) {
  const titleId = useId();
  const { action } = notice;
  const selectAction = () => {
    action?.onSelect();
    onDismiss();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.key === "Escape") onDismiss();
  };
  return (
    <li tabIndex={-1} data-tone={notice.tone} className={styles.item} onFocus={onFocus} onKeyDown={handleKeyDown}>
      <span className={styles.tone}>
        <Icon path={DEFAULT_NOTICE_ICONS[notice.tone]} />
        <span className="nt-sr-only">{labels.tones[notice.tone]}</span>
      </span>
      <div className={styles.text}>
        <p id={titleId} className={styles.title}>
          {notice.title}
        </p>
        {notice.detail === undefined ? null : <p className={styles.detail}>{notice.detail}</p>}
        {action === undefined ? null : <Button onClick={selectAction}>{action.label}</Button>}
      </div>
      <Button aria-label={labels.close} aria-describedby={titleId} className={styles.close} onClick={onDismiss}>
        <Icon path={NOTICE_CLOSE_ICON} />
      </Button>
    </li>
  );
}
