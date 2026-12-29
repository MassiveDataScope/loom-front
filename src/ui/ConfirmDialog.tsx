import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject, type SubmitEvent } from "react";
import type { Violation } from "../core/index.js";
import { Button } from "./Button.js";
import styles from "./ConfirmDialog.module.css";
import { Dialog } from "./Dialog.js";
import { Form } from "./Form.js";
import { FormFocus } from "./form-focus.js";
import { DEFAULT_CONFIRM_DIALOG_LABELS, type ConfirmDialogLabels } from "./form-labels.js";

export interface ConfirmDialogProps {
  readonly isOpen: boolean;
  readonly title: string;
  readonly confirmLabel: string;
  readonly isDangerous?: boolean;
  /** While sending: it can neither be confirmed again nor left. */
  readonly isBusy?: boolean;
  /** It cannot be confirmed, but it can be cancelled. */
  readonly isConfirmDisabled?: boolean;
  /** As on `Form`. */
  readonly violations?: readonly Violation[];
  /** Fields of this kit, or anything else the decision needs. */
  readonly children?: ReactNode;
  readonly labels?: Partial<ConfirmDialogLabels>;
  onConfirm(event: SubmitEvent<HTMLFormElement>): void;
  onCancel(): void;
}

/**
 * Asks to confirm an action, with whatever fields it needs: Enter in one of them confirms.
 *
 * It opens on its first field; with none, on Cancel when the action is dangerous and on the confirmation otherwise.
 * Escape and a press outside cancel. It holds a form of its own, so it cannot be placed inside another one.
 */
export function ConfirmDialog({
  isOpen,
  title,
  confirmLabel,
  isDangerous = false,
  isBusy = false,
  isConfirmDisabled = false,
  violations,
  children,
  labels: labelOverrides,
  onConfirm,
  onCancel,
}: Readonly<ConfirmDialogProps>) {
  const labels = { ...DEFAULT_CONFIRM_DIALOG_LABELS, ...labelOverrides };
  const titleId = useId();
  const { content, initialAction } = useOpeningFocus(isOpen);
  const { confirm, cancel, takeEscape } = useDecision({ isBusy, isConfirmDisabled, onConfirm, onCancel });

  return (
    // Around the dialog, not in it: a press outside leaves the focus on the dialog element itself.
    <div className={styles.keys} onKeyDown={takeEscape}>
      <Dialog open={isOpen} titleId={titleId} onClose={cancel}>
        <div ref={content} className={styles.confirm}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <Form violations={violations} labels={labels} onSubmit={confirm}>
            {children}
            <ConfirmActions
              initialAction={initialAction}
              cancelLabel={labels.cancel}
              confirmLabel={confirmLabel}
              isDangerous={isDangerous}
              isBusy={isBusy}
              isConfirmDisabled={isConfirmDisabled}
              onCancel={cancel}
            />
          </Form>
        </div>
      </Dialog>
    </div>
  );
}

/**
 * Places the focus as the dialog opens: on the first field with an error, else on the first field, else on the
 * action it is given.
 */
function useOpeningFocus(isOpen: boolean) {
  const content = useRef<HTMLDivElement>(null);
  const initialAction = useRef<HTMLButtonElement>(null);
  // After the dialog's own effect, which opens it. Only the opening places the focus: later, the form does.
  useEffect(() => {
    if (!isOpen || !content.current) return;
    const focus = new FormFocus(content.current);
    if (focus.toFirstError() || focus.toFirstField()) return;
    initialAction.current?.focus();
  }, [isOpen]);
  return { content, initialAction };
}

interface ConfirmActionsProps {
  /** Given to the action that loses nothing: cancelling a dangerous one, confirming any other. */
  readonly initialAction: RefObject<HTMLButtonElement | null>;
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly isDangerous: boolean;
  readonly isBusy: boolean;
  readonly isConfirmDisabled: boolean;
  onCancel(): void;
}

/** Cancel and confirm. Neither is ever `disabled`, which would drop the focus it holds. */
function ConfirmActions({
  initialAction,
  cancelLabel,
  confirmLabel,
  isDangerous,
  isBusy,
  isConfirmDisabled,
  onCancel,
}: Readonly<ConfirmActionsProps>) {
  return (
    <div className={styles.actions}>
      <Button ref={isDangerous ? initialAction : undefined} aria-disabled={isBusy || undefined} onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button
        ref={isDangerous ? undefined : initialAction}
        type="submit"
        variant={isDangerous ? "danger" : "primary"}
        aria-disabled={isBusy || isConfirmDisabled || undefined}
      >
        {confirmLabel}
      </Button>
    </div>
  );
}

/** The one owner of when the dialog can be confirmed or left. */
function useDecision({
  isBusy,
  isConfirmDisabled,
  onConfirm,
  onCancel,
}: Pick<ConfirmDialogProps, "onConfirm" | "onCancel"> & { isBusy: boolean; isConfirmDisabled: boolean }) {
  const takeConfirm = useOncePerInstant();
  const cancel = () => {
    if (!isBusy) onCancel();
  };
  const confirm = (event: SubmitEvent<HTMLFormElement>) => {
    if (!isBusy && !isConfirmDisabled) takeConfirm(() => onConfirm(event));
  };
  // Taken over on the key itself: left to the dialog, a second Escape in a row closes it whatever the page says.
  const takeEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };
  return { confirm, cancel, takeEscape };
}

/** Lets one call through until the current instant is over: two clicks can land before the host paints it is busy. */
function useOncePerInstant() {
  const isTaken = useRef(false);
  return (act: () => void) => {
    if (isTaken.current) return;
    isTaken.current = true;
    act();
    // After `act`, so that what the host set is painted before the next call is let through.
    queueMicrotask(() => (isTaken.current = false));
  };
}
