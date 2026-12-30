import { useId } from "react";
import { DateField } from "./DateField.js";
import { FieldDescription, FieldGroup, useField } from "./Field.js";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";
import { DateRange, type Period } from "./date-range.js";
import { DEFAULT_PERIOD_LABELS, type PeriodLabels } from "./form-labels.js";

export type { Period };

export interface PeriodFieldProps {
  readonly label: string;
  /** What the server's violations call each end. */
  readonly names: Period;
  readonly value: Period;
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  readonly labels?: Partial<PeriodLabels> | undefined;
  onChange(value: Period): void;
}

/**
 * A start and an end on two native date inputs, each limiting the other. A start typed after the end is warned of,
 * never corrected.
 */
export function PeriodField({
  label,
  names,
  value,
  min,
  max,
  hint,
  error,
  labels: labelOverrides,
  onChange,
}: Readonly<PeriodFieldProps>) {
  const labels = { ...DEFAULT_PERIOD_LABELS, ...labelOverrides };
  const group = useField({ hint, error });
  const warningId = useId();
  const range = new DateRange(value, min, max);
  const isInvalid = range.isInverted || group.controlProps["aria-invalid"];
  const describedBy = classNames(group.controlProps["aria-describedby"], range.isInverted && warningId) || undefined;

  return (
    <FieldGroup legend={label}>
      <div className={styles.ends}>
        <DateField
          name={names.from}
          label={labels.from}
          value={value.from}
          {...range.fromBounds}
          aria-invalid={isInvalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ from: event.target.value, to: value.to })}
        />
        <DateField
          name={names.to}
          label={labels.to}
          value={value.to}
          {...range.toBounds}
          aria-invalid={isInvalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ from: value.from, to: event.target.value })}
        />
      </div>
      <FieldDescription field={group} />
      {/* Always there: a status that arrives with its text is not always announced. */}
      <p id={warningId} role="status" className={styles.error}>
        {range.isInverted ? labels.inverted : null}
      </p>
    </FieldGroup>
  );
}
