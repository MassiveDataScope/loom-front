import type { ReactNode } from "react";
import type { ApiError } from "../core/index.js";
import styles from "./AccessDenied.module.css";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import { ownText } from "./own-text.js";
import { DEFAULT_ACCESS_DENIED_LABELS, type AccessDeniedLabels } from "./session-labels.js";

const LOCK_ICON = "M4 7h8v6.5H4zM5.5 7V5a2.5 2.5 0 0 1 5 0v2";

export const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

export interface AccessDeniedProps {
  readonly error: ApiError;
  /** The product's text for a `reason` or a `missing` item. Only its own properties count. */
  readonly reasons?: Readonly<Record<string, string>>;
  /** Whom to ask, in the product's words. */
  readonly contact?: ReactNode;
  /** Makes the title a heading of this level; without it the title is plain text, so no outline is broken. */
  readonly headingLevel?: HeadingLevel;
  readonly labels?: Partial<AccessDeniedLabels> | undefined;
  onBack?(): void;
}

/**
 * Says that the person may not do this: content of the page, for a whole page or for the inside of a panel.
 * Of the error it shows only the trace id; what the server calls the refusal is shown in the product's words or not
 * at all.
 */
export function AccessDenied({
  error,
  reasons,
  contact,
  headingLevel,
  labels: labelOverrides,
  onBack,
}: Readonly<AccessDeniedProps>) {
  const labels = { ...DEFAULT_ACCESS_DENIED_LABELS, ...labelOverrides };
  const sent = [error.reason ?? [], error.missing ?? []].flat();
  const explanations = [...new Set(sent.map((key) => ownText(reasons, key)).filter(Boolean))];
  const Title = headingLevel ? (`h${headingLevel}` as const) : "p";

  return (
    <div className={styles.denied}>
      <span className={styles.mark}>
        <Icon path={LOCK_ICON} />
      </span>
      <div className={styles.body}>
        <Title className={styles.title}>{labels.title}</Title>
        {explanations.length > 1 ? (
          <ul className={styles.explanations}>
            {explanations.map((explanation) => (
              <li key={explanation}>{explanation}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.text}>{explanations[0] ?? labels.message}</p>
        )}
        {contact ? <div className={styles.contact}>{contact}</div> : null}
        {onBack ? (
          <Button className={styles.back} onClick={onBack}>
            {labels.back}
          </Button>
        ) : null}
        {error.traceId ? (
          <p className={styles.reference}>
            {labels.reference}: <code translate="no">{error.traceId}</code>
          </p>
        ) : null}
      </div>
    </div>
  );
}
