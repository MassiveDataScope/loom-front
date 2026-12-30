import { useState } from "react";
import type { SignInFailure } from "../core/index.js";
import { Icon } from "./Icon.js";
import { DEFAULT_NOTICE_ICONS } from "./notice-icons.js";
import { DEFAULT_SIGN_IN_ERROR_LABELS, type SignInErrorLabels } from "./session-labels.js";
import styles from "./SignInError.module.css";

const REGIONS = [0, 1] as const;
const SECONDS_PER_MINUTE = 60;

export interface SignInErrorProps {
  readonly failure: SignInFailure | null;
  readonly labels?: Partial<SignInErrorLabels> | undefined;
}

/**
 * Says why signing in did not work, without saying anything about the account: every rejection is drawn and
 * announced alike. Keep it mounted, with `failure={null}` while there is none, so that the first one is announced.
 * A new `SignInFailure` object is announced again, even if it says the same.
 */
export function SignInError({ failure, labels: labelOverrides }: Readonly<SignInErrorProps>) {
  const labels = { ...DEFAULT_SIGN_IN_ERROR_LABELS, ...labelOverrides };
  // Each new failure goes to the other region: a text that replaces an equal one in the same region is not
  // announced, a region that goes from empty to full is.
  const [turn, setTurn] = useState({ failure, region: 0 });
  if (turn.failure !== failure) setTurn({ failure, region: failure ? 1 - turn.region : turn.region });

  return (
    <>
      {REGIONS.map((region) => (
        <div key={region} role="alert">
          {failure && turn.region === region ? (
            <p className={styles.message}>
              <Icon path={DEFAULT_NOTICE_ICONS.error} className={styles.icon} />
              <span>{textOf(failure, labels)}</span>
            </p>
          ) : null}
        </div>
      ))}
    </>
  );
}

/** Reads the kind and the wait, and nothing else. */
function textOf({ kind, retryAfterSeconds }: SignInFailure, labels: SignInErrorLabels): string {
  switch (kind) {
    case "rejected":
      return labels.rejected;
    case "too_many_attempts":
      return labels.tooManyAttempts(retryAfterSeconds ? Math.ceil(retryAfterSeconds / SECONDS_PER_MINUTE) : undefined);
    case "unavailable":
      return labels.unavailable;
    case "offline":
      return labels.offline;
  }
}
