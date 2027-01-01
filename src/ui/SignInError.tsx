import { useState } from "react";
import type { SignInFailure, SignInFailureKind } from "../core/index.js";
import { ErrorMessage } from "./ErrorMessage.js";
import { DEFAULT_SIGN_IN_ERROR_LABELS, type SignInErrorLabels } from "./session-labels.js";

const REGIONS = [0, 1] as const;
const SECONDS_PER_MINUTE = 60;

/** What a person is told of a failed sign-in: of the failure it reads the kind and the wait, and nothing else. */
function signInMessageOf(
  kind: SignInFailureKind,
  retryAfterSeconds: number | undefined,
  labels: SignInErrorLabels,
): string {
  switch (kind) {
    case "rejected":
      return labels.rejected;
    case "too_many_attempts":
      return labels.tooManyAttempts(retryAfterSeconds ? Math.ceil(retryAfterSeconds / SECONDS_PER_MINUTE) : undefined);
    case "unavailable":
      return labels.unavailable;
    case "offline":
      return labels.offline;
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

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
            <ErrorMessage>{signInMessageOf(failure.kind, failure.retryAfterSeconds, labels)}</ErrorMessage>
          ) : null}
        </div>
      ))}
    </>
  );
}
