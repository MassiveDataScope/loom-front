import { useEffect, useImperativeHandle, useRef, useState, type ChangeEvent, type Ref, type RefObject } from "react";
import { FieldFrame, useField, type LabelledFieldProps } from "./Field.js";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";
import { FileRule, type FileRefusal } from "./file-rule.js";
import { DEFAULT_FILE_FIELD_LABELS, type FileFieldLabels } from "./form-labels.js";

export interface FileFieldProps extends LabelledFieldProps {
  /** As on the input, `".csv,image/*"`; unlike there, it is also checked. */
  readonly accept?: string | undefined;
  readonly multiple?: boolean | undefined;
  /** The most one file may weigh. */
  readonly maxBytes?: number | undefined;
  readonly required?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly labels?: Partial<FileFieldLabels> | undefined;
  readonly ref?: Ref<HTMLInputElement>;
  /** The files the input now holds: none after a refusal. */
  onChange?(files: readonly File[]): void;
}

/**
 * A native `<input type="file">`, which takes files chosen or dropped on it, with its label, hint and errors.
 *
 * When a file does not do, it keeps none: it empties itself, so that the form cannot send it, and says which and why
 * until the next choice or the form's reset. The server still has to check.
 */
export function FileField({
  label,
  hint,
  error,
  isLabelHidden,
  maxBytes,
  labels: labelOverrides,
  ref,
  onChange,
  ...rest
}: Readonly<FileFieldProps>) {
  const labels = { ...DEFAULT_FILE_FIELD_LABELS, ...labelOverrides };
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const [refusal, setRefusal] = useFormRefusal(input);
  const ownError =
    refusal &&
    (refusal.reason === "tooLarge"
      ? labels.tooLarge(refusal.file.name, refusal.maxBytes)
      : labels.wrongType(refusal.file.name));
  const field = useField({ ...rest, hint, error, ownError });

  const choose = ({ currentTarget }: ChangeEvent<HTMLInputElement>) => {
    const files = [...(currentTarget.files ?? [])];
    const nextRefusal = new FileRule(rest.accept, maxBytes).refusalOf(files);
    setRefusal(nextRefusal);
    if (nextRefusal) currentTarget.value = "";
    onChange?.(nextRefusal ? [] : files);
  };

  return (
    <FieldFrame field={field} label={label} isLabelHidden={isLabelHidden}>
      <input
        {...rest}
        {...field.controlProps}
        ref={input}
        type="file"
        className={classNames(styles.control, styles.file)}
        onChange={choose}
      />
      {/* Always there: a region that arrives with its text is not announced. */}
      <span role="status" className="nt-sr-only">
        {ownError}
      </span>
    </FieldFrame>
  );
}

/** What was last refused, forgotten when the input's form is reset. */
function useFormRefusal(input: RefObject<HTMLInputElement | null>) {
  const [refusal, setRefusal] = useState<FileRefusal>();
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const forget = () => setRefusal(undefined);
    form.addEventListener("reset", forget);
    return () => form.removeEventListener("reset", forget);
  }, [input]);
  return [refusal, setRefusal] as const;
}
