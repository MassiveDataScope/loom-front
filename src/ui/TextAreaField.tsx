import type { Ref, TextareaHTMLAttributes } from "react";
import { FieldFrame, useField, type LabelledFieldProps } from "./Field.js";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";

export interface TextAreaFieldProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "name">, LabelledFieldProps {
  readonly ref?: Ref<HTMLTextAreaElement>;
}

/** A native `<textarea>` with its label, hint and errors. The value is the host's, as on the textarea itself. */
export function TextAreaField({ label, hint, error, isLabelHidden, className, ...rest }: Readonly<TextAreaFieldProps>) {
  const field = useField({ ...rest, hint, error });
  return (
    <FieldFrame field={field} label={label} isLabelHidden={isLabelHidden}>
      <textarea {...rest} {...field.controlProps} className={classNames(styles.control, styles.area, className)} />
    </FieldFrame>
  );
}
