import styles from "./Icon.module.css";
import { classNames } from "./class-names.js";

/** Points down: the mark of a button that discloses something below it. */
export const CHEVRON_ICON = "M4 6.5 8 10.5l4-4";

export interface IconProps {
  /**
   * SVG path data on a 16 by 16 grid, drawn as a 1.5 stroke in the current colour with no fill. The consumer brings
   * its own icons; the library holds only the ones its own pieces draw, such as the tones of a notice.
   */
  readonly path: string;
  readonly className?: string;
}

/** Always decorative: the control that holds it carries the accessible name. */
export function Icon({ path, className }: IconProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" className={classNames(styles.icon, className)}>
      <path d={path} />
    </svg>
  );
}
