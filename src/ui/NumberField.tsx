import { useId } from "react";
import { FieldFrame, useField } from "./Field.js";
import styles from "./Field.module.css";
import type { TextFieldProps } from "./TextField.js";
import { classNames } from "./class-names.js";

export interface NumberFieldProps extends Omit<TextFieldProps, "type"> {
  /** Shown beside the control, and read with it: `kg`, `€`. */
  readonly unit?: string | undefined;
}

/**
 * A number typed as text: the host gets exactly what was written, a decimal comma included, and the server says
 * whether it will do. It is not `type="number"`, so `min`, `max` and `step` do nothing.
 *
 * It asks for the decimal keyboard, which on some phones has no minus sign: pass `inputMode="text"` for those.
 */
export function NumberField({ label, hint, error, isLabelHidden, className, unit, ...rest }: NumberFieldProps) {
  const unitId = useId();
  const describedBy = classNames(unit && unitId, rest["aria-describedby"]);
  const field = useField({ ...rest, hint, error, "aria-describedby": describedBy });
  return (
    <FieldFrame field={field} label={label} isLabelHidden={isLabelHidden}>
      <div className={styles.measure}>
        <input
          inputMode="decimal"
          {...rest}
          {...field.controlProps}
          type="text"
          className={classNames(styles.control, className)}
        />
        {unit ? (
          <span id={unitId} className={styles.unit}>
            {unit}
          </span>
        ) : null}
      </div>
    </FieldFrame>
  );
}
