import { FieldDescription, FieldGroup, useField } from "./Field.js";
import styles from "./Field.module.css";
import type { SelectOption } from "./SelectField.js";

export interface RadioFieldProps<Value extends string = string> {
  /** What the server's violations call this field. */
  readonly name: string;
  readonly label: string;
  readonly options: readonly SelectOption<Value>[];
  /** The chosen option's value; one that matches none leaves all unchosen. */
  readonly value: NoInfer<Value> | "";
  readonly hint?: string;
  readonly error?: string;
  readonly isLabelHidden?: boolean;
  onChange(value: NoInfer<Value>): void;
}

/**
 * One of a few, as native radios grouped under one legend. They carry `name` as it is, so `FormData` sends the chosen
 * one; as in HTML, two groups of the same name outside a form share their choice.
 */
export function RadioField<Value extends string>({
  name,
  label,
  options,
  value,
  hint,
  error,
  isLabelHidden,
  onChange,
}: Readonly<RadioFieldProps<Value>>) {
  const field = useField({ name, hint, error });
  return (
    <FieldGroup
      legend={label}
      isLegendHidden={isLabelHidden}
      role="radiogroup"
      aria-invalid={field.controlProps["aria-invalid"]}
    >
      {options.map((option) => (
        <label key={option.value} className={styles.inline}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            aria-describedby={field.controlProps["aria-describedby"]}
            className={styles.choice}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
      <FieldDescription field={field} />
    </FieldGroup>
  );
}
