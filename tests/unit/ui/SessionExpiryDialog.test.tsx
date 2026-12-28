import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SessionExpiryDialog, type SessionExpiryDialogProps } from "../../../src/ui";
import { JsdomDialog } from "../../support/jsdom-dialog";

beforeAll(() => JsdomDialog.install());
afterEach(cleanup);

function draw(props: Partial<SessionExpiryDialogProps> = {}) {
  const calls = { onStay: vi.fn(), onSignOut: vi.fn(), onDismiss: vi.fn() };
  const dialog = (next: Partial<SessionExpiryDialogProps>) => (
    <SessionExpiryDialog isOpen secondsLeft={300} canExtend {...calls} {...props} {...next} />
  );
  const view = render(dialog({}));
  return { ...calls, view, redraw: (next: Partial<SessionExpiryDialogProps>) => view.rerender(dialog(next)) };
}

const button = (name: string) => screen.getByRole("button", { name });
const escape = () => fireEvent.keyDown(document.activeElement!, { key: "Escape" });
const timeLeft = () => screen.getByRole("dialog").querySelector("p[data-stage]")!;
const announcement = () => screen.getByRole("status").textContent;

describe("SessionExpiryDialog", () => {
  it("draws nothing while closed", () => {
    draw({ isOpen: false });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("warns, with the focus on staying, described by the explanation and the time", () => {
    draw();
    expect(screen.getByRole("dialog", { name: "Your session is about to close" })).toBeTruthy();
    expect(screen.getByText("Stay signed in to carry on where you are.")).toBeTruthy();
    expect(document.activeElement).toBe(button("Stay signed in"));
    const described = button("Stay signed in")
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)!.textContent);
    expect(described).toEqual(["Stay signed in to carry on where you are.", "Time left: 5 minutes."]);
  });

  it("returns the focus where it was when it closes", () => {
    const calls = { onStay: () => undefined, onSignOut: () => undefined, onDismiss: () => undefined };
    const page = (isOpen: boolean) => (
      <>
        <input aria-label="Notes" defaultValue="half written" />
        <SessionExpiryDialog isOpen={isOpen} secondsLeft={90} canExtend {...calls} />
      </>
    );
    const view = render(page(false));
    screen.getByRole("textbox").focus();
    view.rerender(page(true));
    expect(document.activeElement).toBe(button("Stay signed in"));
    view.rerender(page(false));
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("stays and signs out on their buttons", () => {
    const { onStay, onSignOut, onDismiss } = draw();
    fireEvent.click(button("Stay signed in"));
    fireEvent.click(button("Sign out"));
    expect([onStay.mock.calls.length, onSignOut.mock.calls.length, onDismiss.mock.calls.length]).toEqual([1, 1, 0]);
  });

  it("takes Escape as staying, never as signing out", () => {
    const { onStay, onSignOut, onDismiss } = draw();
    expect(escape()).toBe(false);
    expect([onStay.mock.calls.length, onSignOut.mock.calls.length, onDismiss.mock.calls.length]).toEqual([1, 0, 0]);
  });

  it("takes the platform's own way of closing, a cancel, as staying too", () => {
    const { onStay, onSignOut } = draw();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect([onStay.mock.calls.length, onSignOut.mock.calls.length]).toEqual([1, 0]);
  });

  it("at the maximum length, asks to save and sign in again, and offers no way to stay", () => {
    const { onStay, onSignOut, onDismiss } = draw({ canExtend: false });
    expect(screen.getByText(/maximum length\. Save your work, then sign in again/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stay signed in" })).toBeNull();
    expect(document.activeElement).toBe(button("Go back and save"));
    escape();
    fireEvent.click(button("Go back and save"));
    expect([onStay.mock.calls.length, onSignOut.mock.calls.length, onDismiss.mock.calls.length]).toEqual([0, 0, 2]);
  });

  it("cannot ask to stay twice while it is extending, and still lets the person leave", () => {
    const { onStay, onSignOut } = draw({ isExtending: true });
    const busy = button("Staying signed in…");
    fireEvent.click(busy);
    escape();
    expect(onStay).not.toHaveBeenCalled();
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button("Sign out"));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it.each([
    [300, "Time left: 5 minutes."],
    [119, "Time left: 1 minute."],
    [60, "Time left: 1 minute."],
    [59.2, "Time left: 1 minute."],
    [59, "Time left: 59 seconds."],
    [1, "Time left: 1 second."],
    [0, "It is closing now."],
    [-5, "It is closing now."],
    [Number.NaN, "It is closing now."],
    [Number.POSITIVE_INFINITY, "It is closing now."],
  ])("says %s seconds left as %s", (secondsLeft, text) => {
    draw({ secondsLeft });
    expect(timeLeft().textContent).toBe(text);
  });

  it("tells a screen reader on opening, at one minute and at thirty seconds, and no other time", () => {
    const { redraw } = draw({ secondsLeft: 300 });
    const heard = [announcement()];
    for (let secondsLeft = 299; secondsLeft >= 0; secondsLeft--) {
      redraw({ secondsLeft });
      if (announcement() !== heard.at(-1)) heard.push(announcement());
    }
    expect(heard).toEqual(["Time left: 5 minutes.", "Time left: 1 minute.", "Time left: 30 seconds."]);
    expect(timeLeft().textContent).toBe("It is closing now.");
    expect(timeLeft().closest("[aria-live], [role=status], [role=alert]")).toBeNull();
  });

  it("starts over on each opening", () => {
    const { redraw } = draw({ secondsLeft: 20 });
    expect(announcement()).toBe("Time left: 20 seconds.");
    redraw({ isOpen: false });
    redraw({ isOpen: true, secondsLeft: 200 });
    expect(announcement()).toBe("Time left: 3 minutes.");
  });
});
