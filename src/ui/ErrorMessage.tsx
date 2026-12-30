import type { HTMLAttributes } from "react";
import styles from "./ErrorMessage.module.css";
import { Icon } from "./Icon.js";
import { classNames } from "./class-names.js";
import { ERROR_ICON } from "./notice-icons.js";

/** An error said in the page: the one look of it, led by the icon so that colour is not its only sign. */
export function ErrorMessage({ className, children, ...rest }: Readonly<HTMLAttributes<HTMLDivElement>>) {
  return (
    <div {...rest} className={classNames(styles.message, className)}>
      <Icon path={ERROR_ICON} className={styles.icon} />
      <div className={styles.body}>{children}</div>
    </div>
  );
}
