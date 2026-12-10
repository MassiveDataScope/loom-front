import { useId, useRef, useState } from "react";
import { NOTICE_TONES, type NoticeCenter, type NoticeTone } from "../src/core";
import { Button, Dialog, Panel } from "../src/ui";
import styles from "./playground.module.css";

const BURST_SIZE = 20;
const DIALOG_NOTICE_DELAY_MS = 500;
const TONE_TITLES = {
  info: "Saved",
  success: "Export ready",
  warning: "Disk almost full",
  error: "Export failed",
} as const satisfies Record<NoticeTone, string>;

export interface NoticeDemoProps {
  /** The centre the page's one `NoticeRegion` shows. */
  readonly center: NoticeCenter;
}

/** Raises every kind of notice a product can: each tone, an action, a burst, a repeated id and one under a modal dialog. */
export function NoticeDemo({ center }: NoticeDemoProps) {
  const dialogTitleId = useId();
  const syncRuns = useRef(0);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [lastAction, setLastAction] = useState("");

  const notifyBurst = () => {
    for (let count = 1; count <= BURST_SIZE; count += 1)
      center.notify({ tone: "error", title: `Notice ${count} of ${BURST_SIZE}` });
  };
  const notifySameId = () => {
    syncRuns.current += 1;
    center.notify({ id: "sync", tone: "warning", title: `Sync run ${syncRuns.current}` });
  };
  const notifyUnderDialog = () => {
    setIsDialogOpen(true);
    window.setTimeout(
      () => center.notify({ tone: "success", title: "Finished under the dialog" }),
      DIALOG_NOTICE_DELAY_MS,
    );
  };
  return (
    <Panel title="Notices">
      <div className={styles.row}>
        {NOTICE_TONES.map((tone) => (
          <Button
            key={tone}
            onClick={() => center.notify({ tone, title: TONE_TITLES[tone], detail: `A ${tone} notice.` })}
          >
            Notify {tone}
          </Button>
        ))}
        <Button
          onClick={() =>
            center.notify({
              tone: "success",
              title: "Report ready",
              action: { label: "View report", onSelect: () => setLastAction("Report opened") },
            })
          }
        >
          Notify with action
        </Button>
        <Button
          onClick={() =>
            center.notify({
              tone: "warning",
              title: "Disk almost full",
              action: { label: "OK", onSelect: () => setLastAction("Acknowledged") },
            })
          }
        >
          Notify with a short action
        </Button>
        <Button onClick={notifyBurst}>Notify a burst</Button>
        <Button onClick={notifySameId}>Notify the same id</Button>
        <Button onClick={notifyUnderDialog}>Notify under a dialog</Button>
      </div>
      <p>{lastAction}</p>
      <Dialog open={isDialogOpen} titleId={dialogTitleId} onClose={() => setIsDialogOpen(false)}>
        <h2 id={dialogTitleId}>A notice arrives while this is open</h2>
        <Button onClick={() => setIsDialogOpen(false)}>Close dialog</Button>
      </Dialog>
    </Panel>
  );
}
