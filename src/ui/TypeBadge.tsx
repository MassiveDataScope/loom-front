import { Icon } from "./Icon.js";
import type { TypeFamily } from "./column.js";
import styles from "./TypeBadge.module.css";

/** The clock drawn for temporal columns: the only icon the library itself uses. */
const CLOCK_PATH = "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 4.5V8l2.5 1.5";

const GLYPHS: Record<Exclude<TypeFamily, "temporal">, string> = {
  integer: "#",
  decimal: ".0",
  text: "Aa",
  boolean: "tf",
  nested: "{}",
};

export const TYPE_BADGE_VARIANTS = ["filled", "plain"] as const;
export type TypeBadgeVariant = (typeof TYPE_BADGE_VARIANTS)[number];

export interface TypeBadgeProps {
  readonly family: TypeFamily;
  /** `plain` drops the filled square: a bare coloured glyph for dense places such as grid headers. */
  readonly variant?: TypeBadgeVariant;
}

/** Shape, letter and colour say the same thing three times. Decorative: the exact type is announced as text nearby. */
export function TypeBadge({ family, variant = "filled" }: TypeBadgeProps) {
  return (
    <span aria-hidden="true" data-family={family} data-variant={variant} className={styles.badge}>
      {family === "temporal" ? <Icon path={CLOCK_PATH} className={styles.glyphIcon} /> : GLYPHS[family]}
    </span>
  );
}
