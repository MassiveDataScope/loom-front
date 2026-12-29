import type { Ref, SelectHTMLAttributes } from "react";
import { FieldFrame, useField, type LabelledFieldProps } from "./Field.js";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";

export interface SelectOption<Value extends string = string> {
  readonly value: Value;
  readonly label: string;
}

export interface SelectFieldProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children" | "name">, LabelledFieldProps {
  readonly options: readonly SelectOption[];
  readonly ref?: Ref<HTMLSelectElement>;
}

/** A native `<select>` with its label, hint and errors. */
export function SelectField({
  label,
  options,
  hint,
  error,
  isLabelHidden,
  className,
  ...rest
}: Readonly<SelectFieldProps>) {
  const field = useField({ ...rest, hint, error });
  return (
    <FieldFrame field={field} label={label} isLabelHidden={isLabelHidden}>
      <select {...rest} {...field.controlProps} className={classNames(styles.control, className)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}
