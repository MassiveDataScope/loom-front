import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionAccount } from "../../../src/core";
import { AccountMenu } from "../../../src/ui";
import { JsdomPopover } from "../../support/jsdom-popover";

beforeAll(() => JsdomPopover.install());
afterEach(cleanup);

const ANA: SessionAccount = { id: "u1", name: "Ana Ruiz", roles: ["analyst", "editor", "analyst", "admin"] };
const NAMES = { analyst: "Analyst", editor: "Editor" };

const trigger = () => screen.getByRole("button", { name: /Ana Ruiz/ });
const panel = () => document.getElementById(trigger().getAttribute("aria-controls")!)!;
const isOpen = () => trigger().getAttribute("aria-expanded") === "true";

function open(extra: Partial<Parameters<typeof AccountMenu>[0]> = {}) {
  const onSignOut = vi.fn();
  const view = render(
    <>
      <AccountMenu account={ANA} roleNames={NAMES} onSignOut={onSignOut} {...extra} />
      <button type="button">Elsewhere</button>
    </>,
  );
  fireEvent.click(trigger());
  return { onSignOut, view };
}

describe("AccountMenu", () => {
  it("shows the name and the first role with how many more, duplicates counted once", () => {
    render(<AccountMenu account={ANA} roleNames={NAMES} onSignOut={() => undefined} />);
    expect(trigger().textContent).toBe("Ana Ruiz Analyst +2");
    expect(isOpen()).toBe(false);
    expect(JsdomPopover.isOpen(panel())).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens with the full name, every role and the way out, taking the focus to the trigger", () => {
    open();
    expect(isOpen()).toBe(true);
    expect(JsdomPopover.isOpen(panel())).toBe(true);
    expect(within(panel()).getByText("Ana Ruiz")).toBeTruthy();
    expect(
      within(panel())
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Analyst", "Editor", "admin"]);
    expect(within(panel()).getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(document.activeElement).toBe(trigger());
  });

  it("closes on a second press", () => {
    open();
    fireEvent.click(trigger());
    expect(isOpen()).toBe(false);
  });

  it("closes on Escape and returns the focus to the trigger, keeping the key from the page", () => {
    const { view } = open();
    const onKeyDown = vi.fn();
    view.container.addEventListener("keydown", onKeyDown);
    const signOut = screen.getByRole("button", { name: "Sign out" });
    signOut.focus();
    const isNotPrevented = fireEvent.keyDown(signOut, { key: "Escape" });
    expect(isOpen()).toBe(false);
    expect(isNotPrevented).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("closes on a press outside, not on one inside", () => {
    open();
    // The browser dismisses the popover, which the browser specs check: here, what lets it and what follows.
    expect(panel().getAttribute("popover")).toBe("auto");
    expect(trigger().getAttribute("popovertarget")).toBe(panel().id);
    fireEvent.pointerDown(within(panel()).getByText("Editor"));
    expect(isOpen()).toBe(true);
    act(() => panel().hidePopover());
    expect(isOpen()).toBe(false);
  });

  it("closes when the focus leaves it, not when it moves within", () => {
    open();
    act(() => screen.getByRole("button", { name: "Sign out" }).focus());
    expect(isOpen()).toBe(true);
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(isOpen()).toBe(false);
  });

  it("signs out once, and not again while the sign-out is in progress", () => {
    const { onSignOut, view } = open();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);

    view.rerender(<AccountMenu account={ANA} onSignOut={onSignOut} isSigningOut />);
    const busy = screen.getByRole("button", { name: "Signing out…" });
    fireEvent.click(busy);
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    expect((busy as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows nothing about roles when there are none", () => {
    open({ account: { id: "u1", name: "Ana Ruiz", roles: [] } });
    expect(trigger().textContent).toBe("Ana Ruiz");
    expect(within(panel()).queryByRole("list")).toBeNull();
    expect(panel().textContent).not.toContain("Roles");
  });

  it("shows one role without a count", () => {
    open({ account: { id: "u1", name: "Ana Ruiz", roles: ["editor"] } });
    expect(trigger().textContent).toBe("Ana Ruiz Editor");
  });

  it("shows a role as received unless the product's own properties name it", () => {
    open({ account: { id: "u1", name: "Ana Ruiz", roles: ["constructor", "__proto__"] } });
    expect(
      within(panel())
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["constructor", "__proto__"]);
  });

  it("stands in for a name that is blank", () => {
    render(<AccountMenu account={{ id: "u1", name: "  ", roles: [] }} onSignOut={() => undefined} />);
    expect(screen.getByRole("button", { name: "Account" })).toBeTruthy();
  });
});
