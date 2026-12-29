import type { InputHTMLAttributes, Ref } from "react";
import { FieldFrame, useField } from "./Field.js";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  /** What the server's violations call this field. */
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  /** Hides the label from view; it still names the control. */
  readonly isLabelHidden?: boolean;
  readonly ref?: Ref<HTMLInputElement>;
}

/** A native `<input>` with its label, hint and errors. The value is the host's, as on the input itself. */
export function TextField({ label, hint, error, isLabelHidden, className, ...rest }: Readonly<TextFieldProps>) {
  const field = useField({ ...rest, hint, error });
  return (
    <FieldFrame field={field} label={label} isLabelHidden={isLabelHidden}>
      <input {...rest} {...field.controlProps} className={classNames(styles.control, className)} />
    </FieldFrame>
  );
}
