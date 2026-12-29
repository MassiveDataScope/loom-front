import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, type ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MenuButton, Tooltip } from "../../../src/ui";
import { JsdomPopover } from "../../support/jsdom-popover";

beforeAll(() => JsdomPopover.install());
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const control = () => screen.getByRole("button", { name: "Save" });
const tip = () => screen.getByRole("tooltip", { hidden: true });
const isShown = () => JsdomPopover.isOpen(tip());
const wait = (ms: number) => void act(() => void vi.advanceTimersByTime(ms));
const hover = (pointerType = "mouse") => fireEvent.pointerEnter(control().parentElement!, { pointerType });
const leave = () => fireEvent.pointerLeave(control().parentElement!, { pointerType: "mouse" });

function show(child: ReactElement<{ "aria-describedby"?: string }> = <button type="button">Save</button>) {
  return render(<Tooltip text="Keeps your changes">{child}</Tooltip>, { wrapper: StrictMode });
}

/** jsdom cannot tell a keyboard's focus from a pointer's: the test says which it is. */
function focusAs(isRingShown: boolean, element: HTMLElement = control()) {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    if (selector !== ":focus-visible") return matches.call(this, selector);
    return isRingShown && this === document.activeElement;
  });
  // jsdom's `querySelector` judges the ring by itself, from the pointer events before.
  const querySelector = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, "querySelector").mockImplementation(function (this: Element, selector: string) {
    if (selector !== ":focus-visible") return querySelector.call(this, selector);
    return isRingShown && this.contains(document.activeElement) ? document.activeElement : null;
  });
  void act(() => element.focus());
}

/** A control that brings more with it, as a panel's button does. */
function WithMore({ isOpen, ...props }: { readonly isOpen?: boolean; readonly "aria-describedby"?: string }) {
  return (
    <>
      <button type="button" {...props}>
        Save
      </button>
      <button type="button" aria-expanded={isOpen}>
        Details
      </button>
    </>
  );
}

describe("Tooltip", () => {
  it("describes its control with its text, without naming it", () => {
    show();

    expect(control().getAttribute("aria-describedby")).toBe(tip().id);
    expect(tip().textContent).toBe("Keeps your changes");
    expect(tip().getAttribute("popover")).toBe("manual");
    expect(isShown()).toBe(false);
  });

  it("keeps the description its control already had", () => {
    show(
      <button type="button" aria-describedby="other">
        Save
      </button>,
    );

    expect(control().getAttribute("aria-describedby")).toBe(`other ${tip().id}`);
  });

  it("appears under the mouse after a short wait", () => {
    show();

    hover();
    wait(299);
    expect(isShown()).toBe(false);
    wait(1);

    expect(isShown()).toBe(true);
    expect(tip().style.top).not.toBe("");
  });

  it("does not appear when the mouse only passes by", () => {
    show();
    hover();
    wait(100);

    leave();
    wait(1000);

    expect(isShown()).toBe(false);
  });

  it("stays while the pointer crosses into it, and goes once it leaves", () => {
    show();
    hover();
    wait(300);

    leave();
    wait(50);
    hover();
    wait(1000);
    expect(isShown()).toBe(true);

    leave();
    wait(100);
    expect(isShown()).toBe(false);
  });

  it("appears at once with the keyboard's focus and goes when the focus leaves", () => {
    show();

    focusAs(true);
    expect(isShown()).toBe(true);

    void act(() => control().blur());
    expect(isShown()).toBe(false);
  });

  it("stays for the keyboard's focus when a mouse passes by", () => {
    show();
    focusAs(true);

    hover();
    leave();
    wait(1000);

    expect(isShown()).toBe(true);
  });

  it("does not appear for a focus that shows no ring", () => {
    show();

    focusAs(false);

    expect(isShown()).toBe(false);
  });

  it("does not appear for a touch, nor for the focus the touch brings", () => {
    show();
    hover("touch");
    fireEvent.pointerDown(control(), { pointerType: "touch" });
    fireEvent.pointerUp(control(), { pointerType: "touch" });
    focusAs(true);
    wait(1000);

    expect(isShown()).toBe(false);
  });

  it("appears again for the keyboard after a press that took no focus", () => {
    show();
    fireEvent.pointerDown(control(), { pointerType: "mouse" });
    fireEvent.click(control());

    focusAs(true);

    expect(isShown()).toBe(true);
  });

  it("goes when its control is pressed", () => {
    show();
    hover();
    wait(300);

    fireEvent.pointerDown(control(), { pointerType: "mouse" });

    expect(isShown()).toBe(false);
  });

  it("closes with Escape without moving the focus, keeping the key to itself", () => {
    const onKeyDown = vi.fn();
    render(
      <div onKeyDown={onKeyDown}>
        <Tooltip text="Keeps your changes">
          <button type="button">Save</button>
        </Tooltip>
      </div>,
    );
    focusAs(true);

    const isDefaultKept = fireEvent.keyDown(control(), { key: "Escape" });

    expect(isDefaultKept).toBe(false);
    expect(onKeyDown).not.toHaveBeenCalled();
    expect(isShown()).toBe(false);
    expect(document.activeElement).toBe(control());
  });

  it("closes with Escape when only the mouse is on it, and listens no longer", () => {
    show();
    hover();
    wait(300);

    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(false);
    expect(isShown()).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
  });

  it("leaves no timer and no listener behind when it goes", () => {
    const view = show();
    hover();
    wait(300);
    leave();

    view.unmount();

    expect(vi.getTimerCount()).toBe(0);
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
  });
});

describe("Tooltip around a menu button of an icon alone", () => {
  const trigger = () => screen.getByRole("button", { name: "Actions" });
  const item = () => screen.getByRole("menuitem", { name: "Rename" });
  const isMenuOpen = () => trigger().getAttribute("aria-expanded") === "true";
  const onKeyDown = vi.fn();

  function showWithMenu() {
    onKeyDown.mockClear();
    render(
      <div onKeyDown={onKeyDown}>
        <Tooltip text="Keeps your changes">
          <MenuButton label="Actions" isIconOnly items={[{ key: "rename", label: "Rename", onChoose: vi.fn() }]} />
        </Tooltip>
      </div>,
      { wrapper: StrictMode },
    );
  }

  it("describes the button and shows with the keyboard's focus on it", () => {
    showWithMenu();

    focusAs(true, trigger());

    expect(trigger().getAttribute("aria-describedby")).toBe(tip().id);
    expect(isShown()).toBe(true);
  });

  it("gets out of the way of the open menu, and leaves it its Escape", () => {
    showWithMenu();
    focusAs(true, trigger());

    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item());
    expect(isShown()).toBe(false);

    fireEvent.keyDown(item(), { key: "Escape" });
    expect(isMenuOpen()).toBe(false);
  });

  it("stays away when the menu gives the focus back, so the next Escape is not spent on it", () => {
    showWithMenu();
    focusAs(true, trigger());
    fireEvent.keyDown(trigger(), { key: "ArrowDown" });

    fireEvent.keyDown(item(), { key: "Escape" });

    expect(document.activeElement).toBe(trigger());
    expect(isShown()).toBe(false);
    onKeyDown.mockClear();
    fireEvent.keyDown(trigger(), { key: "Escape" });
    expect(onKeyDown).toHaveBeenCalledOnce();
  });

  it("does not show for a mouse that comes over while the menu is open", () => {
    showWithMenu();
    fireEvent.click(trigger());

    fireEvent.pointerEnter(trigger().parentElement!, { pointerType: "mouse" });
    wait(1000);

    expect(isShown()).toBe(false);
  });
});

describe("Tooltip around a control with more inside", () => {
  const more = () => screen.getByRole("button", { name: "Details" });

  it("asks only its own control whether something is open, under a mouse or the keyboard", () => {
    show(<WithMore isOpen />);

    hover();
    wait(300);
    expect(isShown()).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    focusAs(true);

    expect(isShown()).toBe(true);
  });

  it("goes when the mouse leaves, though the keyboard's focus is on something else inside", () => {
    show(<WithMore />);
    hover();
    wait(300);
    focusAs(true, more());
    hover();
    wait(300);
    expect(isShown()).toBe(true);
    expect(document.activeElement).toBe(more());

    leave();
    wait(100);

    expect(isShown()).toBe(false);
  });
});
