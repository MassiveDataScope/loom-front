import { useState } from "react";
import type { SignInFailure } from "../core/index.js";
import { ErrorMessage } from "./ErrorMessage.js";
import { DEFAULT_SIGN_IN_ERROR_LABELS, type SignInErrorLabels } from "./session-labels.js";
import { SignInMessage } from "./sign-in-message.js";

const REGIONS = [0, 1] as const;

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
            <ErrorMessage>{new SignInMessage(failure, labels).text}</ErrorMessage>
          ) : null}
        </div>
      ))}
    </>
  );
}
