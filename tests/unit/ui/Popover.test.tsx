import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MenuButton, Popover } from "../../../src/ui";
import { JsdomPopover } from "../../support/jsdom-popover";

beforeAll(() => JsdomPopover.install());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const trigger = () => screen.getByRole("button", { name: "Filters" });
const panel = () => document.getElementById(trigger().getAttribute("aria-controls")!)!;
const isOpen = () => trigger().getAttribute("aria-expanded") === "true";

function show(title?: string) {
  return render(
    <>
      <Popover label="Filters" title={title} className="mine">
        <input aria-label="Name" />
      </Popover>
      <button type="button">Elsewhere</button>
    </>,
    { wrapper: StrictMode },
  );
}

describe("Popover", () => {
  it("is a closed button that says it opens a dialog, and names the panel it controls", () => {
    show();

    expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger().className).toContain("mine");
    expect(isOpen()).toBe(false);
    expect(panel().getAttribute("role")).toBe("dialog");
    expect(panel().getAttribute("popover")).toBe("auto");
    // What the browser needs to leave a press on the button out of its light dismiss.
    expect(trigger().getAttribute("popovertarget")).toBe(panel().id);
    expect(JsdomPopover.isOpen(panel())).toBe(false);
  });

  it("opens with the focus on the panel, named by its title", () => {
    show("Refine the list");

    fireEvent.click(trigger());

    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Refine the list" }));
  });

  it("is named by its button when it has no title", () => {
    show();

    fireEvent.click(trigger());

    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Filters" }));
  });

  it("closes from its button, which keeps the focus", () => {
    show();
    fireEvent.click(trigger());

    fireEvent.click(trigger());

    expect(isOpen()).toBe(false);
    expect(JsdomPopover.isOpen(panel())).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("closes with Escape from inside, giving the focus back and keeping the key to itself", () => {
    show();
    fireEvent.click(trigger());
    screen.getByRole("textbox").focus();

    const isDefaultKept = fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });

    expect(isDefaultKept).toBe(false);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it("does not let that Escape reach what is around it, but does once closed", () => {
    const onKeyDown = vi.fn();
    render(
      <div onKeyDown={onKeyDown}>
        <Popover label="Filters">text</Popover>
      </div>,
    );
    fireEvent.click(trigger());

    fireEvent.keyDown(trigger(), { key: "Escape" });
    expect(onKeyDown).not.toHaveBeenCalled();
    fireEvent.keyDown(trigger(), { key: "Escape" });
    expect(onKeyDown).toHaveBeenCalledOnce();
  });

  it("leaves alone an Escape that something inside it already used", () => {
    render(
      <Popover label="Filters">
        <input aria-label="Name" onKeyDown={(event) => event.preventDefault()} />
      </Popover>,
    );
    fireEvent.click(trigger());

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });

    expect(isOpen()).toBe(true);
  });

  it("takes no focus back when the browser closes it for a press on nothing", () => {
    show();
    fireEvent.click(trigger());
    act(() => panel().blur());

    act(() => panel().hidePopover());

    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it.each(["the panel", "something inside it", "its button"])(
    "closes when the focus goes from %s to a control outside",
    (from) => {
      show();
      fireEvent.click(trigger());
      if (from === "something inside it") act(() => screen.getByRole("textbox").focus());
      if (from === "its button") act(() => trigger().focus());
      const elsewhere = screen.getByRole("button", { name: "Elsewhere" });

      act(() => elsewhere.focus());

      expect(isOpen()).toBe(false);
      expect(document.activeElement).toBe(elsewhere);
    },
  );

  it("stays open while the focus goes between its button and its panel", () => {
    show();
    fireEvent.click(trigger());

    act(() => screen.getByRole("textbox").focus());
    act(() => trigger().focus());
    act(() => screen.getByRole("textbox").focus());

    expect(isOpen()).toBe(true);
  });

  it("stays open when the focus leaves for no control, as when it leaves the window", () => {
    show();
    fireEvent.click(trigger());
    act(() => screen.getByRole("textbox").focus());

    act(() => screen.getByRole("textbox").blur());

    expect(isOpen()).toBe(true);
  });

  it("stays open while the focus is in a menu inside it", () => {
    render(
      <Popover label="Filters">
        <MenuButton label="Actions" items={[{ key: "clear", label: "Clear", onChoose: () => undefined }]} />
      </Popover>,
    );
    fireEvent.click(trigger());

    fireEvent.click(screen.getByRole("button", { name: "Actions" }));

    expect(document.activeElement?.textContent).toBe("Clear");
    expect(isOpen()).toBe(true);
  });

  it("passes its description on to its button", () => {
    render(
      <Popover label="Filters" aria-describedby="why">
        text
      </Popover>,
    );

    expect(trigger().getAttribute("aria-describedby")).toBe("why");
  });

  it("lines up with its button's start, which right to left is the right edge", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(400, 50, 100, 30));
    render(
      <div dir="rtl">
        <Popover label="Filters">text</Popover>
      </div>,
    );

    fireEvent.click(trigger());

    expect(panel().style.left).toBe("300px");
  });

  it("is placed again on a scroll or a resize, only while open", () => {
    show();
    const measure = vi.spyOn(trigger(), "getBoundingClientRect");

    fireEvent.click(trigger());
    const afterOpening = measure.mock.calls.length;
    expect(panel().style.top).not.toBe("");
    fireEvent.scroll(document);
    fireEvent(window, new Event("resize"));
    expect(measure.mock.calls.length).toBe(afterOpening + 2);

    fireEvent.click(trigger());
    fireEvent.scroll(document);
    fireEvent(window, new Event("resize"));
    expect(measure.mock.calls.length).toBe(afterOpening + 2);
  });

  it("is not placed again by the scrolling of its own content", () => {
    show();
    const measure = vi.spyOn(trigger(), "getBoundingClientRect");
    fireEvent.click(trigger());
    const afterOpening = measure.mock.calls.length;

    fireEvent.scroll(panel());

    expect(measure.mock.calls.length).toBe(afterOpening);
  });

  it("stops listening when it is taken away while open", () => {
    const view = show();
    const measure = vi.spyOn(trigger(), "getBoundingClientRect");
    fireEvent.click(trigger());
    const afterOpening = measure.mock.calls.length;

    view.unmount();
    fireEvent.scroll(document);
    fireEvent(window, new Event("resize"));

    expect(measure.mock.calls.length).toBe(afterOpening);
  });
});
