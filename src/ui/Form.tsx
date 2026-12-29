import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormHTMLAttributes,
  type Ref,
  type SubmitEvent,
} from "react";
import type { Violation } from "../core/index.js";
import styles from "./Form.module.css";
import { classNames } from "./class-names.js";
import { FormFieldsContext } from "./form-context.js";
import { FormFocus } from "./form-focus.js";
import { DEFAULT_FORM_LABELS, type FormLabels } from "./form-labels.js";

export interface FormProps extends Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit" | "noValidate" | "action"> {
  /**
   * What the server refused, such as `ApiError.violations`. Each list that is new, by identity, moves the focus:
   * pass the same array for as long as it is the same answer.
   */
  readonly violations?: readonly Violation[];
  readonly labels?: Partial<FormLabels>;
  readonly ref?: Ref<HTMLFormElement>;
  /** The native submission is already stopped. */
  onSubmit(event: SubmitEvent<HTMLFormElement>): void;
}

/**
 * A native `<form>` that shows each violation beside the field of its name, and at the top those that no field on
 * screen takes. When violations arrive, the focus goes to the first field with an error, or else to that notice.
 *
 * Give each field its own `name`: a violation of a repeated one is shown beside every field that carries it.
 */
export function Form({
  violations,
  labels: labelOverrides,
  ref,
  className,
  children,
  onSubmit,
  ...rest
}: Readonly<FormProps>) {
  const labels = { ...DEFAULT_FORM_LABELS, ...labelOverrides };
  const formRef = useRef<HTMLFormElement>(null);
  useImperativeHandle(ref, () => formRef.current!, []);
  const { names, register } = useFieldNames();
  const unplaced = violations?.filter((violation) => !names.includes(violation.field)) ?? [];

  useEffect(() => {
    if (formRef.current && violations?.length) new FormFocus(formRef.current).toFirstError();
  }, [violations]);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(event);
  };

  return (
    <FormFieldsContext value={{ violations: violations ?? [], register }}>
      <form {...rest} ref={formRef} noValidate className={classNames(styles.form, className)} onSubmit={submit}>
        {unplaced.length > 0 ? <UnplacedViolations title={labels.unplaced} violations={unplaced} /> : null}
        {children}
      </form>
    </FormFieldsContext>
  );
}

/** The names of the fields on screen, one entry per field. */
function useFieldNames() {
  const [names, setNames] = useState<readonly string[]>([]);
  const register = useCallback((name: string) => {
    setNames((current) => [...current, name]);
    return () =>
      setNames((current) => {
        const gone = current.indexOf(name);
        return current.filter((_, index) => index !== gone);
      });
  }, []);
  return { names, register };
}

interface UnplacedViolationsProps {
  readonly title: string;
  readonly violations: readonly Violation[];
}

function UnplacedViolations({ title, violations }: Readonly<UnplacedViolationsProps>) {
  return (
    <div role="alert" tabIndex={-1} data-unplaced="" className={styles.unplaced}>
      <p className={styles.title}>{title}</p>
      <ul className={styles.list}>
        {violations.map((violation, index) => (
          <li key={index}>
            <code>{violation.field}</code> <span>{violation.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
