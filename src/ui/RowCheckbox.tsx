import { useLayoutEffect, useRef } from "react";
import styles from "./DataTable.module.css";

export interface RowCheckboxProps {
  readonly label: string;
  readonly isChecked: boolean;
  readonly isMixed?: boolean;
  readonly isDisabled: boolean;
  readonly tabIndex?: -1 | undefined;
  readonly onChange: () => void;
}

/** A checkbox whose `<label>` fills its cell, so that a click beside it checks and never selects the row. */
export function RowCheckbox({ label, isChecked, isMixed = false, isDisabled, tabIndex, onChange }: RowCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  // Only a property of the element, and a click clears it: set it again after every draw.
  useLayoutEffect(() => {
    if (ref.current) ref.current.indeterminate = isMixed;
  });
  return (
    <label className={styles.checkArea}>
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        checked={isChecked}
        disabled={isDisabled}
        tabIndex={tabIndex}
        onChange={onChange}
      />
    </label>
  );
}
