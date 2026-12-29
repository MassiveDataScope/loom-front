import { FieldFrame, useField } from "./Field.js";
import styles from "./Field.module.css";
import type { TextFieldProps } from "./TextField.js";
import { classNames } from "./class-names.js";

export type CheckboxFieldProps = Omit<TextFieldProps, "type">;

/** A native checkbox with its label after it, its hint and errors. */
export function CheckboxField({ label, hint, error, isLabelHidden, className, ...rest }: Readonly<CheckboxFieldProps>) {
  const field = useField({ ...rest, hint, error });
  return (
    <FieldFrame field={field} label={label} isLabelHidden={isLabelHidden} layout="inline">
      <input {...rest} {...field.controlProps} type="checkbox" className={classNames(styles.choice, className)} />
    </FieldFrame>
  );
}
