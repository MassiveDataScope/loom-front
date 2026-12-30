// @vitest-environment jsdom
import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Violation } from "../../../src/core/violation";
import { ConfirmDialog, type ConfirmDialogProps } from "../../../src/ui/ConfirmDialog";
import { RadioField } from "../../../src/ui/RadioField";
import { TextField } from "../../../src/ui/TextField";
import { JsdomDialog } from "../../support/jsdom-dialog";

afterEach(cleanup);

beforeAll(() => JsdomDialog.install());

const NOTHING = vi.fn();
const REASONS = [
  { value: "data", label: "Wrong data" },
  { value: "source", label: "Poor source" },
];

function Fixture(props: Partial<ConfirmDialogProps>) {
  return (
    <StrictMode>
      <ConfirmDialog
        isOpen
        title="Publish the post?"
        confirmLabel="Publish"
        onConfirm={NOTHING}
        onCancel={NOTHING}
        {...props}
      />
    </StrictMode>
  );
}

const note = <TextField name="note" label="Note" />;

/** What a person finds in the open dialog. */
class Asked {
  static get confirm(): HTMLElement {
    return screen.getByRole("button", { name: "Publish" });
  }

  static get cancel(): HTMLElement {
    return screen.getByRole("button", { name: "Cancel" });
  }

  static get note(): HTMLElement {
    return screen.getByRole("textbox", { name: "Note" });
  }

  /** A click on the scrim lands on the dialog itself, outside its box. */
  static pressOutside(): void {
    fireEvent.click(screen.getByRole("dialog"), { clientX: 10, clientY: 10 });
  }
}

describe("ConfirmDialog", () => {
  it("shows nothing while closed", () => {
    render(<Fixture isOpen={false}>{note}</Fixture>);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("is a dialog named by its title, with what the host puts in it and its two actions", () => {
    render(<Fixture>{note}</Fixture>);

    expect(screen.getByRole("dialog", { name: "Publish the post?" })).toBeTruthy();
    expect(Asked.note).toBeTruthy();
    expect(Asked.confirm.getAttribute("type")).toBe("submit");
    expect(Asked.confirm.dataset.variant).toBe("primary");
    expect(Asked.cancel.getAttribute("type")).toBe("button");
  });

  it("draws a dangerous confirmation as such and takes other words", () => {
    render(<Fixture isDangerous labels={{ cancel: "Cancelar" }} />);

    expect(Asked.confirm.dataset.variant).toBe("danger");
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });

  it("confirms with its button and cancels with Cancel, Escape and a press outside", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<Fixture onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(Asked.confirm);
    fireEvent.click(Asked.cancel);
    fireEvent.keyDown(Asked.confirm, { key: "Escape" });
    Asked.pressOutside();

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it("takes Escape over on the key, so that a second one in a row cannot close it behind the host's back", () => {
    render(<Fixture isBusy />);

    expect(fireEvent.keyDown(Asked.confirm, { key: "Escape" })).toBe(false);
    expect(fireEvent.keyDown(Asked.confirm, { key: "a" })).toBe(true);
  });

  it("takes Escape over with the focus on the dialog itself, where a press outside leaves it", () => {
    render(<Fixture isBusy />);

    expect(fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })).toBe(false);
  });

  it("leaves alone an Escape that something inside already used", () => {
    const onCancel = vi.fn();
    render(
      <Fixture onCancel={onCancel}>
        <TextField name="note" label="Note" onKeyDown={(event) => event.preventDefault()} />
      </Fixture>,
    );

    fireEvent.keyDown(Asked.note, { key: "Escape" });

    expect(onCancel).not.toHaveBeenCalled();
  });

  it("can neither confirm again nor be left while busy, and keeps the focus on its buttons", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<Fixture isBusy onConfirm={onConfirm} onCancel={onCancel} />);
    Asked.confirm.focus();

    fireEvent.click(Asked.confirm);
    fireEvent.click(Asked.cancel);
    fireEvent.keyDown(Asked.confirm, { key: "Escape" });
    Asked.pressOutside();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    for (const button of [Asked.confirm, Asked.cancel]) {
      expect(button.getAttribute("aria-disabled")).toBe("true");
      expect(button.hasAttribute("disabled")).toBe(false);
    }
  });

  it("puts the busy ring on the confirmation alone", () => {
    render(<Fixture isBusy />);

    expect(Asked.confirm.dataset.busy).toBe("true");
    expect(Asked.cancel.dataset.busy).toBeUndefined();
  });

  it("can be cancelled but not confirmed while confirming is disabled", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<Fixture isConfirmDisabled onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(Asked.confirm);
    fireEvent.click(Asked.cancel);

    expect(Asked.confirm.getAttribute("aria-disabled")).toBe("true");
    expect(Asked.cancel.hasAttribute("aria-disabled")).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("confirms once on two clicks of the same instant, and again on a later one", async () => {
    const onConfirm = vi.fn();
    render(<Fixture onConfirm={onConfirm} />);

    await act(async () => {
      Asked.confirm.click();
      Asked.confirm.click();
    });
    expect(onConfirm).toHaveBeenCalledOnce();

    await act(async () => Asked.confirm.click());
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});

describe("the focus of a ConfirmDialog", () => {
  it.each([
    ["Publish", false],
    ["Cancel", true],
  ])("opens on %s when it asks nothing else (dangerous: %s)", (name, isDangerous) => {
    render(<Fixture isDangerous={isDangerous} />);

    expect(document.activeElement).toBe(screen.getByRole("button", { name }));
  });

  it("opens on its first field, dangerous or not", () => {
    render(<Fixture isDangerous>{note}</Fixture>);

    expect(document.activeElement).toBe(Asked.note);
  });

  it("opens on the chosen option of a first group", () => {
    render(
      <Fixture>
        <RadioField name="reason" label="Reason" options={REASONS} value="source" onChange={NOTHING} />
      </Fixture>,
    );

    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Poor source" }));
  });

  it("opens on the wrong field when it is opened with violations", () => {
    render(
      <Fixture violations={[new Violation("reason", "Required")]}>
        {note}
        <TextField name="reason" label="Reason" />
      </Fixture>,
    );

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Reason" }));
  });

  it("goes to what is wrong when violations arrive, the notice included, under the title", () => {
    const { rerender } = render(<Fixture>{note}</Fixture>);
    Asked.confirm.focus();

    rerender(<Fixture violations={[new Violation("stock", "None left")]}>{note}</Fixture>);

    const notice = screen.getByRole("alert");
    expect(document.activeElement).toBe(notice);
    expect(notice.textContent).toContain("None left");
    expect(screen.getByRole("heading").compareDocumentPosition(notice)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each([
    ["nothing wrong", undefined],
    ["violations from the start", [new Violation("note", "Required")]],
  ])("returns to what opened it, with %s", (_, violations) => {
    function Opener() {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <StrictMode>
          <button type="button" onClick={() => setIsOpen(true)}>
            Open
          </button>
          <ConfirmDialog
            isOpen={isOpen}
            title="Sure?"
            confirmLabel="Yes"
            onConfirm={NOTHING}
            onCancel={() => setIsOpen(false)}
            violations={violations}
          >
            {note}
          </ConfirmDialog>
        </StrictMode>
      );
    }
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(Asked.note);

    fireEvent.click(Asked.cancel);

    expect(document.activeElement).toBe(opener);
  });
});
