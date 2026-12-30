import { useContext, useId, useLayoutEffect, type ReactNode } from "react";
import styles from "./Field.module.css";
import { classNames } from "./class-names.js";
import { FormFieldsContext } from "./form-context.js";

/** What every field with one label takes. */
export interface LabelledFieldProps {
  /** What the server's violations call this field. */
  readonly name: string;
  readonly label: string;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  /** Hides the label from view; it still names the control. */
  readonly isLabelHidden?: boolean | undefined;
}

export interface FieldOptions {
  /** What the server's violations call it; a group that has no name of its own takes none. */
  readonly name?: string;
  readonly id?: string;
  readonly hint?: string;
  readonly error?: string;
  /** What the control itself found wrong, said after the host's `error`. */
  readonly ownError?: string | undefined;
  /** Ids of other texts that also describe the control. */
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
}

/**
 * The one owner of what surrounds a control: its ids, what describes it, whether it is wrong and, inside a `Form`,
 * the violations of its name, which it also tells the form it shows.
 */
export function useField({ name, id, hint, error, ownError, ...own }: FieldOptions) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const form = useContext(FormFieldsContext);
  const register = form?.register;
  useLayoutEffect(() => (name === undefined ? undefined : register?.(name)), [register, name]);

  const violations = form?.violations.filter((violation) => violation.field === name) ?? [];
  const messages = [error, ownError].flatMap((message) => (message ? [message] : []));
  messages.push(...violations.map((violation) => violation.message));
  const hintId = hint ? `${generatedId}-hint` : undefined;
  const errorId = messages.length > 0 ? `${generatedId}-error` : undefined;
  return {
    controlProps: {
      id: controlId,
      "aria-invalid": messages.length > 0 ? true : own["aria-invalid"],
      "aria-describedby": classNames(own["aria-describedby"], hintId, errorId) || undefined,
    },
    description: { hintId, hint, errorId, messages },
  };
}

export type Field = ReturnType<typeof useField>;

/** The hint and every error of a field, under the ids its control points at. */
export function FieldDescription({ field }: { readonly field: Field }) {
  const { hintId, hint, errorId, messages } = field.description;
  return (
    <>
      {hintId ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {errorId ? (
        <div id={errorId} className={styles.errors}>
          {messages.map((message, index) => (
            <p key={index} className={styles.error}>
              {message}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}

export interface FieldFrameProps {
  readonly field: Field;
  readonly label: string;
  readonly isLabelHidden?: boolean | undefined;
  /** `inline` puts the control before its label, as a checkbox reads. */
  readonly layout?: "stacked" | "inline";
  readonly children: ReactNode;
}

/** A labelled control with its hint and errors. */
export function FieldFrame({ field, label, isLabelHidden, layout = "stacked", children }: Readonly<FieldFrameProps>) {
  const caption = (
    <label htmlFor={field.controlProps.id} className={isLabelHidden ? "nt-sr-only" : styles.label}>
      {label}
    </label>
  );
  return (
    <div className={styles.field}>
      {layout === "inline" ? (
        <div className={styles.inline}>
          {children}
          {caption}
        </div>
      ) : (
        <>
          {caption}
          {children}
        </>
      )}
      <FieldDescription field={field} />
    </div>
  );
}

export interface FieldGroupProps {
  readonly legend: string;
  readonly isLegendHidden?: boolean;
  readonly role?: "radiogroup";
  readonly "aria-invalid"?: FieldOptions["aria-invalid"];
  readonly children: ReactNode;
}

/** Controls that answer one question, under one legend. */
export function FieldGroup({ legend, isLegendHidden, role, children, ...aria }: Readonly<FieldGroupProps>) {
  const legendId = useId();
  return (
    <fieldset {...aria} role={role} aria-labelledby={legendId} className={styles.group}>
      <legend id={legendId} className={isLegendHidden ? "nt-sr-only" : styles.label}>
        {legend}
      </legend>
      <div className={styles.field}>{children}</div>
    </fieldset>
  );
}
