import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MenuButton, type MenuButtonProps } from "../../../src/ui";
import { JsdomPopover } from "../../support/jsdom-popover";

beforeAll(() => JsdomPopover.install());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onRename = vi.fn();
const onArchive = vi.fn();
const onDelete = vi.fn();
const ITEMS: MenuButtonProps["items"] = [
  { key: "rename", label: "Rename", onChoose: onRename },
  { key: "report", label: "Report", href: "#report" },
  { key: "archive", label: "Archive", isDisabled: true, onChoose: onArchive },
  { key: "delete", label: "Delete", isDangerous: true, onChoose: onDelete },
];

const trigger = () => screen.getByRole("button", { name: "Actions" });
const isOpen = () => trigger().getAttribute("aria-expanded") === "true";
const item = (name: string) => screen.getByRole("menuitem", { name, hidden: true });
const focused = () => document.activeElement?.textContent;
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

function show(extra: Partial<MenuButtonProps> = {}) {
  return render(
    <>
      <MenuButton label="Actions" items={ITEMS} {...extra} />
      <button type="button">Elsewhere</button>
    </>,
    { wrapper: StrictMode },
  );
}

function open(extra: Partial<MenuButtonProps> = {}) {
  const view = show(extra);
  fireEvent.click(trigger());
  return view;
}

describe("MenuButton", () => {
  it("is a closed button that says it opens a menu named after it", () => {
    show({ className: "mine" });
    const menu = document.getElementById(trigger().getAttribute("aria-controls")!)!;

    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger().getAttribute("popovertarget")).toBe(menu.id);
    expect(trigger().className).toContain("mine");
    expect(isOpen()).toBe(false);
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.getAttribute("popover")).toBe("auto");
    expect(menu.getAttribute("aria-labelledby")).toBe(trigger().id);
  });

  it("opens on a click, which Enter and Space also give, with the focus on the first item", () => {
    open();

    expect(isOpen()).toBe(true);
    expect(focused()).toBe("Rename");
  });

  it.each([
    ["ArrowDown", "Rename"],
    ["ArrowUp", "Delete"],
  ])("opens with %s on %s", (key, first) => {
    show();
    trigger().focus();

    const isDefaultKept = press(key);

    expect(isDefaultKept).toBe(false);
    expect(isOpen()).toBe(true);
    expect(focused()).toBe(first);
  });

  it("closes from its button, which keeps the focus", () => {
    open();

    fireEvent.click(trigger());

    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("moves with the arrows, round both ends, the disabled item included, and with Home and End", () => {
    open();
    const walked = ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "Home", "End"].map((key) => {
      press(key);
      return focused();
    });

    expect(walked).toEqual(["Report", "Archive", "Delete", "Rename", "Delete", "Rename", "Delete"]);
    expect(screen.getAllByRole("menuitem", { hidden: true }).map((node) => node.tabIndex)).toEqual([-1, -1, -1, -1]);
  });

  it("jumps to the next item that starts with the letter typed", () => {
    open();
    const walked = ["r", "R", "r", "d", "z"].map((key) => {
      press(key);
      return focused();
    });

    expect(walked).toEqual(["Report", "Rename", "Report", "Delete", "Delete"]);
  });

  it("leaves a shortcut of the browser alone", () => {
    open();

    expect(fireEvent.keyDown(item("Rename"), { key: "r", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(item("Rename"), { key: "d", metaKey: true })).toBe(true);
    expect(focused()).toBe("Rename");
  });

  it("closes, gives the focus back and then runs what was chosen", () => {
    open();
    let focusWhenChosen: Element | null = null;
    onDelete.mockImplementationOnce(() => (focusWhenChosen = document.activeElement));

    fireEvent.click(item("Delete"));

    expect(onDelete).toHaveBeenCalledOnce();
    expect(isOpen()).toBe(false);
    // What it opens can take the focus from the button, and give it back there.
    expect(focusWhenChosen).toBe(trigger());
  });

  it("does nothing with a disabled item, which can be reached", () => {
    open();

    fireEvent.click(item("Archive"));

    expect(onArchive).not.toHaveBeenCalled();
    expect(isOpen()).toBe(true);
    expect(item("Archive").getAttribute("aria-disabled")).toBe("true");
  });

  it("makes a destination a real link, which Space follows too", () => {
    open();
    const link = item("Report");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("#report");
    const onClick = vi.fn();
    link.addEventListener("click", onClick);
    link.focus();

    press(" ");

    expect(onClick).toHaveBeenCalledOnce();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("gives a disabled link no destination to follow", () => {
    open({ items: [{ key: "report", label: "Report", href: "#report", isDisabled: true }] });

    expect(item("Report").hasAttribute("href")).toBe(false);
  });

  it("closes with Escape, keeping the key from what is around it", () => {
    open();

    const isDefaultKept = press("Escape");

    expect(isDefaultKept).toBe(false);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("closes with Tab and lets the focus move on from the button", () => {
    open();

    const isDefaultKept = press("Tab");

    expect(isDefaultKept).toBe(true);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("closes with Option+Tab, which is how Safari moves between controls", () => {
    open();

    const isDefaultKept = fireEvent.keyDown(document.activeElement!, { key: "Tab", altKey: true });

    expect(isDefaultKept).toBe(true);
    expect(isOpen()).toBe(false);
  });

  it("stays open for a Tab that belongs to the browser's own tabs", () => {
    open();

    fireEvent.keyDown(document.activeElement!, { key: "Tab", ctrlKey: true });

    expect(isOpen()).toBe(true);
  });

  it("leaves the focus where it is when the browser closes it for a press elsewhere", () => {
    open();
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    elsewhere.focus();

    act(() => screen.getByRole("menu", { hidden: true }).hidePopover());

    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(elsewhere);
  });

  it("marks a dangerous item", () => {
    open();

    expect(item("Delete").getAttribute("data-danger")).toBe("true");
    expect(item("Rename").hasAttribute("data-danger")).toBe(false);
  });

  it("can be an icon alone, still named by its label", () => {
    show({ isIconOnly: true });

    expect(trigger().textContent).toBe("");
    expect(trigger().querySelector("svg")).toBeTruthy();
  });

  it.each(["Tab", "Escape"])("takes the focus itself when it has no items, so that %s closes it", (key) => {
    open({ items: [] });
    expect(document.activeElement).toBe(screen.getByRole("menu"));

    press(key);

    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("passes its description on to its button", () => {
    show({ "aria-describedby": "why" });

    expect(trigger().getAttribute("aria-describedby")).toBe("why");
  });
});

describe("the weight of a menu's button", () => {
  it.each([
    [true, "quiet"],
    [false, "secondary"],
  ])("with isIconOnly %s is %s", (isIconOnly, variant) => {
    show({ isIconOnly });

    expect(trigger().dataset.variant).toBe(variant);
  });
});
