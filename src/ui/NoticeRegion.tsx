import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import type { Notice, NoticeCenter, ShownNotice } from "../core/index.js";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import styles from "./NoticeRegion.module.css";
import { DEFAULT_NOTICE_ICONS, NOTICE_CLOSE_ICON } from "./notice-icons.js";
import { DEFAULT_NOTICE_LABELS, type NoticeLabels } from "./notice-labels.js";

interface FocusHandoff {
  /** The notice that had the focus, or null when the region itself had it. */
  readonly noticeId: string | null;
  /** Where the focus was before it entered the region, or null when it came from nowhere: the start of the page. */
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
 * The hotkey, pressed alone and with no modal dialog open, takes the focus to the latest notice. Escape closes the
 * notice that has the focus, and goes no further: the page's own Escape shortcuts do not fire. When a notice is
 * removed while the focus is in it, whoever took it, the focus moves to the notice that takes its place, or back to
 * where it was before it entered the region, or to the region itself; never to the start of the page. A focus the
 * person has already moved away is left where they put it. A region that unmounts with the focus inside hands it
 * to the one that takes over, or back to where it came from, which is the start of the page only when it came
 * from there.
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
  return (
    <NoticeLandmark
      center={center}
      holder={claimant}
      visible={visible}
      labels={labels}
      hotkey={hotkey}
      modalDetector={modalDetector}
    />
  );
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
  const lostFocusId = useRef<string | null>(null);
  const hoveredId = useRef<string | null>(null);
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
      const isHotkeyAlone =
        event.key === hotkey && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
      const latest = list.current?.lastElementChild;
      // Under a modal dialog the notices are inert: taking the key would leave the person nowhere.
      if (!isHotkeyAlone || isModalOpen || !(latest instanceof HTMLElement)) return;
      event.preventDefault();
      latest.focus();
    };
    document.addEventListener("keydown", focusLatest);
    return () => document.removeEventListener("keydown", focusLatest);
  }, [hotkey, isModalOpen]);

  /** Never recomputed: a notice reports through it only as it leaves, and a new function would make it report on every render. */
  const keepLostFocus = useCallback((noticeId: string) => {
    lostFocusId.current = noticeId;
  }, []);

  // One path for every way a notice leaves under the pointer or the focus: the person closes it, the product withdraws it, it expires.
  useEffect(() => {
    const previousIds = drawnIds.current;
    drawnIds.current = drawn.map((shown) => shown.notice.id);
    // No pointer leaves a notice that is removed under it, so nothing else would lift this pause.
    if (hoveredId.current !== null && !drawnIds.current.includes(hoveredId.current)) {
      hoveredId.current = null;
      center.resume("pointer", holder);
    }
    const lostId = lostFocusId.current;
    lostFocusId.current = null;
    if (lostId === null) return;
    const items = Array.from(list.current?.children ?? []);
    const successor = items[Math.min(previousIds.indexOf(lostId), items.length - 1)];
    if (successor instanceof HTMLElement) {
      successor.focus();
      return;
    }
    const origin = focusOrigin.current;
    focusOrigin.current = null;
    (origin?.isConnected ? origin : section.current)?.focus();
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
    const items = list.current;
    // The cleanup of a layout effect runs before React takes the section out of the page, while the focus is still in it.
    return () => {
      if (!landmark?.contains(document.activeElement)) return;
      const place = Array.from(items?.children ?? []).findIndex((item) => item.contains(document.activeElement));
      FOCUS_HANDOFFS.set(center, { noticeId: drawnIds.current[place] ?? null, origin: focusOrigin.current });
    };
  }, [center]);

  const handlePointerOver = (event: PointerEvent<HTMLElement>) => {
    const place = Array.from(list.current?.children ?? []).findIndex((item) => item.contains(event.target as Node));
    const noticeId = drawnIds.current[place];
    if (noticeId === undefined) return;
    center.pause("pointer", holder);
    hoveredId.current = noticeId;
  };
  const handlePointerLeave = () => {
    hoveredId.current = null;
    center.resume("pointer", holder);
  };
  const handleFocus = (event: FocusEvent<HTMLElement>) => {
    center.pause("focus", holder);
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) focusOrigin.current = from;
  };
  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    center.resume("focus", holder);
    // A window that loses the focus leaves it on the element; anything else is the person going elsewhere for good.
    if (document.activeElement !== event.target) focusOrigin.current = null;
  };
  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label={`${labels.region} (${hotkey})`}
      className={styles.region}
      onPointerOver={handlePointerOver}
      onPointerLeave={handlePointerLeave}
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
            onRemovedWithFocus={keepLostFocus}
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
  return useSyncExternalStore(
    subscribe,
    modalDetector ?? (() => document.querySelector("dialog:modal") !== null),
    () => false,
  );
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
  /** Called as the notice is removed from the page with the focus still in it. Must stay the same between renders. */
  onRemovedWithFocus(noticeId: string): void;
  onDismiss(): void;
}

function NoticeItem({ notice, labels, onRemovedWithFocus, onDismiss }: Readonly<NoticeItemProps>) {
  const item = useRef<HTMLLIElement>(null);
  const titleId = useId();
  const noticeId = notice.id;

  useLayoutEffect(() => {
    const element = item.current;
    // The cleanup of a layout effect runs before React takes the item out of the page: afterwards nobody can tell a
    // notice that was removed under the focus from a focus the person had already moved to the page's background.
    return () => {
      if (element?.contains(document.activeElement)) onRemovedWithFocus(noticeId);
    };
  }, [noticeId, onRemovedWithFocus]);

  const { action } = notice;
  const selectAction = () => {
    const outcome = action?.onSelect();
    if (outcome instanceof Promise) {
      // A rejection is reported like a thrown error, and the notice stays open for another try.
      outcome.then(onDismiss, (error: unknown) => globalThis.reportError(error));
      return;
    }
    onDismiss();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.key !== "Escape") return;
    // The Escape is the notice's: a shortcut of the page must not close something else with the same press.
    event.stopPropagation();
    event.preventDefault();
    onDismiss();
  };
  return (
    <li ref={item} tabIndex={-1} data-tone={notice.tone} className={styles.item} onKeyDown={handleKeyDown}>
      <span className={styles.tone}>
        <Icon path={DEFAULT_NOTICE_ICONS[notice.tone]} />
        <span className="nt-sr-only">{labels.tones[notice.tone]}</span>
      </span>
      <div className={styles.text}>
        <p id={titleId} className={styles.title}>
          {notice.title}
        </p>
        {notice.detail === undefined ? null : <p className={styles.detail}>{notice.detail}</p>}
        {action === undefined ? null : (
          <Button className={styles.action} onClick={selectAction}>
            {action.label}
          </Button>
        )}
      </div>
      <Button aria-label={labels.close} aria-describedby={titleId} className={styles.close} onClick={onDismiss}>
        <Icon path={NOTICE_CLOSE_ICON} />
      </Button>
    </li>
  );
}
