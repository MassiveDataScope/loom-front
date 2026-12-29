import type { Violation } from "../core/index.js";
import styles from "./ViolationList.module.css";

/** Each violation with its field and message. A server may repeat one, so they are told apart by their place. */
export function ViolationList({ violations }: { readonly violations: readonly Violation[] }) {
  return (
    <ul className={styles.list}>
      {violations.map((violation, index) => (
        <li key={index}>
          <code>{violation.field}</code> <span>{violation.message}</span>
        </li>
      ))}
    </ul>
  );
}
