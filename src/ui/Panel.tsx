import { useId, type ReactNode } from "react";
import styles from "./Panel.module.css";
import { classNames } from "./class-names.js";

export interface PanelProps {
  readonly title: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  /** Lays the content edge to edge, for content that is itself a framed surface (a results sheet). */
  readonly isFlush?: boolean;
}

/** A titled surface; exposed as a landmark region named by its heading. */
export function Panel({ title, actions, children, className, isFlush = false }: PanelProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-flush={isFlush || undefined}
      className={classNames(styles.panel, className)}
    >
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
