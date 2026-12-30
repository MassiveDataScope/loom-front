import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Button } from "./Button.js";
import { Dialog } from "./Dialog.js";
import shared from "./DialogContent.module.css";
import { classNames } from "./class-names.js";
import { DEFAULT_SESSION_EXPIRY_LABELS, type SessionExpiryLabels } from "./session-labels.js";
import styles from "./SessionExpiryDialog.module.css";

export interface SessionExpiryDialogProps {
  readonly isOpen: boolean;
  /** Shown in minutes from one minute up, in seconds below. Anything but a positive number reads as closing now. */
  readonly secondsLeft: number;
  /** `false` once the session has reached its maximum length. */
  readonly canExtend: boolean;
  readonly isExtending?: boolean;
  readonly labels?: Partial<SessionExpiryLabels> | undefined;
  onStay(): void;
  onSignOut(): void;
  /** Closes the warning without extending; only asked for when the session cannot be extended. */
  onDismiss(): void;
}

/**
 * Warns that the session is about to close. It draws what it is given: the host counts the time down.
 *
 * Escape and a press outside do what the focused button does: stay, or, when the session cannot be extended, close
 * the warning to go and save. Neither ever signs out, and closing never leaves a session that could have been kept
 * to run out unnoticed. The focus returns to where it was.
 */
export function SessionExpiryDialog({
  isOpen,
  secondsLeft,
  canExtend,
  isExtending = false,
  labels: labelOverrides,
  onStay,
  onSignOut,
  onDismiss,
}: Readonly<SessionExpiryDialogProps>) {
  const labels = { ...DEFAULT_SESSION_EXPIRY_LABELS, ...labelOverrides };
  const titleId = useId();
  const mainAction = useRef<HTMLButtonElement>(null);
  const stay = isExtending ? undefined : onStay;
  const close = canExtend ? stay : onDismiss;

  // After the dialog's own effect, which opens it: the focus goes to the action that loses nothing.
  useEffect(() => {
    if (isOpen) mainAction.current?.focus();
  }, [isOpen, canExtend]);

  return (
    <Dialog open={isOpen} titleId={titleId} onClose={() => close?.()}>
      <ExpiryWarning
        titleId={titleId}
        mainAction={mainAction}
        time={new TimeLeft(secondsLeft)}
        canExtend={canExtend}
        isExtending={isExtending}
        labels={labels}
        onMainAction={close}
        onSignOut={onSignOut}
      />
    </Dialog>
  );
}

const SECONDS_PER_MINUTE = 60;
const LAST_CALL_SECONDS = 30;

/** What is left of a session, from whatever number the host counted. */
class TimeLeft {
  private readonly seconds: number;

  constructor(secondsLeft: number) {
    this.seconds = Number.isFinite(secondsLeft) && secondsLeft > 0 ? Math.ceil(secondsLeft) : 0;
  }

  /** The stretches a screen reader is told about once each. */
  get stage(): "early" | "lastMinute" | "lastCall" {
    if (this.seconds > SECONDS_PER_MINUTE) return "early";
    return this.seconds > LAST_CALL_SECONDS ? "lastMinute" : "lastCall";
  }

  /** Whole minutes are rounded down, so the person is never told of more time than there is. */
  textWith(labels: SessionExpiryLabels): string {
    if (this.seconds === 0) return labels.closingNow;
    if (this.seconds < SECONDS_PER_MINUTE) return labels.timeLeft(labels.seconds(this.seconds));
    return labels.timeLeft(labels.minutes(Math.floor(this.seconds / SECONDS_PER_MINUTE)));
  }
}

interface ExpiryWarningProps {
  readonly titleId: string;
  readonly mainAction: RefObject<HTMLButtonElement | null>;
  readonly time: TimeLeft;
  readonly canExtend: boolean;
  readonly isExtending: boolean;
  readonly labels: SessionExpiryLabels;
  /** Absent while there is nothing left to ask for. */
  readonly onMainAction: (() => void) | undefined;
  onSignOut(): void;
}

/** What the open dialog holds. It is mounted afresh on each opening, and so is what it has announced. */
function ExpiryWarning({
  titleId,
  mainAction,
  time,
  canExtend,
  isExtending,
  labels,
  onMainAction,
  onSignOut,
}: Readonly<ExpiryWarningProps>) {
  const explanationId = useId();
  const announcementId = useId();
  const { stage } = time;
  const text = time.textWith(labels);
  const [announced, setAnnounced] = useState({ stage, text });
  if (announced.stage !== stage) setAnnounced({ stage, text });

  const isStaying = canExtend && isExtending;
  const mainLabel = canExtend ? (isStaying ? labels.extending : labels.stay) : labels.dismiss;
  // Taken over on the key itself: left to the dialog, a second Escape in a row closes it whatever the page says.
  const takeEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onMainAction?.();
  };

  return (
    // Focusable so that a press on its text keeps the focus, and the Escape, inside.
    <div className={classNames(shared.content, styles.warning)} tabIndex={-1} onKeyDown={takeEscape}>
      <h2 id={titleId} className={shared.title}>
        {labels.title}
      </h2>
      <p id={explanationId} className={styles.text}>
        {canExtend ? labels.extendable : labels.ending}
      </p>
      <p data-stage={stage} className={styles.time}>
        {text}
      </p>
      {/* Read with the focused button on opening, and by itself when its text changes: never each second. */}
      <p id={announcementId} role="status" className="nt-sr-only">
        {announced.text}
      </p>
      <div className={shared.actions}>
        <Button onClick={onSignOut}>{labels.signOut}</Button>
        <Button
          ref={mainAction}
          variant="primary"
          aria-disabled={isStaying || undefined}
          aria-describedby={`${explanationId} ${announcementId}`}
          onClick={onMainAction}
        >
          {mainLabel}
        </Button>
      </div>
    </div>
  );
}
