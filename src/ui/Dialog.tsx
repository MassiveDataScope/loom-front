import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import styles from "./Dialog.module.css";
import { classNames } from "./class-names.js";

export const DIALOG_ANCHORS = ["center", "corner", "corner-end"] as const;
export type DialogAnchor = (typeof DIALOG_ANCHORS)[number];

export interface DialogSize {
  readonly width: string;
  readonly height: string;
}

export interface DialogProps {
  readonly open: boolean;
  /** Id of the element that names the dialog; set on `aria-labelledby`. */
  readonly titleId: string;
  /**
   * `center` (the default, native centring), `corner`: anchored to the bottom-left of the viewport with room
   * left above and to the right, or `corner-end`: its mirror, anchored to the bottom-right with room left
   * above and to the left, for whatever sits behind the scrim.
   */
  readonly anchor?: DialogAnchor;
  /** Explicit box size; without it the dialog shrinks to its content. */
  readonly size?: DialogSize;
  readonly className?: string;
  readonly children: ReactNode;
  onClose(): void;
}

/**
 * A primitive on the native `<dialog>`: `showModal` gives it the top layer, a focus trap and an
 * inert background for free. Esc and a click on the scrim both close it; the element that had
 * focus before it opened gets it back, so opening and closing this never costs a place in the page.
 *
 * Only `onClose` closes it: a host that keeps it open is not overruled. An Escape is left to what is inside when
 * that says so with `preventDefault`, is composing text, is a search field to be emptied, or is an open popover
 * that Escape closes.
 */
export function Dialog({
  open,
  titleId,
  anchor = "center",
  size,
  className,
  children,
  onClose,
}: Readonly<DialogProps>) {
  const ref = useRef<HTMLDialogElement>(null);
  const takeEscape = useWaysOut(ref, onClose);

  // Imperative by nature: a dialog is only modal, focus-trapped and inert-behind when `showModal()` opened it.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      opener?.focus();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      onKeyDown={takeEscape}
      aria-labelledby={titleId}
      data-anchor={anchor}
      className={classNames(styles.dialog, className)}
      style={size ? { width: size.width, height: size.height } : undefined}
    >
      {open ? children : null}
    </dialog>
  );
}

/** Every way of asking to close a dialog, led to `onClose`. @returns what takes Escape on the dialog. */
function useWaysOut(ref: RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // A close request that is no key press, such as Android's back, fires `cancel`: it takes the same path.
    const onCancel = (event: Event) => {
      // A file input fires it too, when its chooser is left empty-handed, and it bubbles up to here.
      if (event.target !== dialog) return;
      event.preventDefault();
      onCloseRef.current();
    };
    // A click lands on the dialog element itself only when it falls outside its box: on the `::backdrop`.
    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const isInside =
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom;
      if (!isInside) onCloseRef.current();
    };
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("click", onClick);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("click", onClick);
    };
  }, [ref]);

  // Taken over on the key itself: left to the browser, a second or third Escape closes it whatever the host says.
  const takeEscape = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Escape" || !isEscapeForTheDialog(event)) return;
    event.preventDefault();
    onClose();
  };
  return takeEscape;
}

/** Whether a press of Escape inside a dialog is the dialog's, not that of something inside it. */
function isEscapeForTheDialog(event: KeyboardEvent<HTMLDialogElement>): boolean {
  const { defaultPrevented, nativeEvent, currentTarget, target } = event;
  // React sends up the keys of a dialog inside this one, even through a portal: they are that one's.
  if (!(target instanceof Element) || target.closest("dialog") !== currentTarget) return false;
  if (defaultPrevented || nativeEvent.isComposing || isFilledSearch(target)) return false;
  // A `manual` popover does not close on Escape, so it has no claim on it.
  return currentTarget.querySelector(':popover-open:not([popover="manual"])') === null;
}

/** A search field with text, which its Escape empties. */
function isFilledSearch(target: Element): boolean {
  return target instanceof HTMLInputElement && target.type === "search" && target.value !== "";
}
