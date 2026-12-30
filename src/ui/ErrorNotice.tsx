import type { ApiError } from "../core/index.js";
import { Button } from "./Button.js";
import { ErrorMessage } from "./ErrorMessage.js";
import styles from "./ErrorNotice.module.css";
import { ViolationList } from "./ViolationList.js";

export interface ErrorNoticeProps {
  readonly error: ApiError;
  readonly title?: string;
  readonly onRetry?: () => void;
  /** Text of the retry action; the host passes it translated. */
  readonly retryLabel?: string;
}

/** Says what failed in the server's own words: message, field violations, code and trace id to quote. */
export function ErrorNotice({ error, title, onRetry, retryLabel = "Retry" }: ErrorNoticeProps) {
  const violations = error.violations;
  return (
    <ErrorMessage role="alert">
      {title ? <p className={styles.title}>{title}</p> : null}
      <p className={styles.message}>{error.message}</p>
      {violations.length > 0 ? <ViolationList violations={violations} /> : null}
      <p className={styles.meta}>
        <code>{error.code}</code>
        {error.traceId ? <code>{error.traceId}</code> : null}
      </p>
      {onRetry ? <Button onClick={onRetry}>{retryLabel}</Button> : null}
    </ErrorMessage>
  );
}
