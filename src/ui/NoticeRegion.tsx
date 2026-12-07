import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type { Notice, NoticeCenter, ShownNotice } from "../core/index.js";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import styles from "./NoticeRegion.module.css";
import { DEFAULT_NOTICE_ICONS, NOTICE_CLOSE_ICON } from "./notice-icons.js";
import { DEFAULT_NOTICE_LABELS, type NoticeLabels } from "./notice-labels.js";

export interface NoticeRegionProps {
  /**
   * The queue this region shows. One region per centre: a second one on the same centre draws nothing while the
   * first is mounted, and takes over when it unmounts.
   */
  readonly center: NoticeCenter;
  readonly labels?: Partial<NoticeLabels>;
}

/**
 * The landmark that shows a centre's notices and announces each one once: errors ahead of what assistive
 * technology is reading, the rest when it pauses. Mount it once, before the first notice. A notice never
 * takes the focus.
 */
export function NoticeRegion({ center, labels: labelOverrides }: NoticeRegionProps) {
  const labels = { ...DEFAULT_NOTICE_LABELS, ...labelOverrides };
  const { visible, regionOwner } = useSyncExternalStore(center.subscribe, center.getSnapshot, center.getSnapshot);
  const [claimant] = useState(() => ({}));

  useEffect(() => center.claimRegion(claimant), [center, claimant]);

  if (regionOwner !== claimant) return null;
  return (
    <section aria-label={labels.region} className={styles.region}>
      <LiveAnnouncer visible={visible} labels={labels} />
      <ol className={styles.list}>
        {visible.map(({ notice }) => (
          <NoticeItem key={notice.id} notice={notice} labels={labels} onDismiss={() => center.dismiss(notice.id)} />
        ))}
      </ol>
    </section>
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
  onDismiss(): void;
}

function NoticeItem({ notice, labels, onDismiss }: NoticeItemProps) {
  const titleId = useId();
  const { action } = notice;
  const selectAction = () => {
    action?.onSelect();
    onDismiss();
  };
  return (
    <li data-tone={notice.tone} className={styles.item}>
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
