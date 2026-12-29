import type { InputHTMLAttributes, Ref } from "react";
import { FieldFrame, useField, type LabelledFieldProps } from "./Field.js";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "name">, LabelledFieldProps {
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
