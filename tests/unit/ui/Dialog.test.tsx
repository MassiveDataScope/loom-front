// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Dialog } from "../../../src/ui/Dialog";
import { JsdomDialog } from "../../support/jsdom-dialog";

afterEach(cleanup);

beforeAll(() => JsdomDialog.install());

function Fixture({ onClose }: { onClose(): void }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Dialog
        open={open}
        titleId="fixture-title"
        onClose={() => {
          setOpen(false);
          onClose();
        }}
      >
        <h2 id="fixture-title">A dialog</h2>
        <button type="button">Inside</button>
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("opens modally, names itself and closes on Esc, returning focus to the opener", () => {
    const onClose = vi.fn();
    render(<Fixture onClose={onClose} />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole("dialog", { name: "A dialog" });
    expect(dialog.hasAttribute("open")).toBe(true);

    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it("closes on a click outside its box, but not on a click inside it", () => {
    const onClose = vi.fn();
    render(<Fixture onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog", { name: "A dialog" });
    dialog.getBoundingClientRect = () =>
      ({ top: 100, left: 100, right: 300, bottom: 300, width: 200, height: 200 }) as DOMRect;

    fireEvent.click(screen.getByRole("button", { name: "Inside" }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(dialog, { clientX: 10, clientY: 10 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("anchors to the bottom-left corner and sizes itself when asked", () => {
    render(
      <Dialog open titleId="t" anchor="corner" size={{ width: "40rem", height: "30rem" }} onClose={() => undefined}>
        <h2 id="t">Peek</h2>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Peek" });
    expect(dialog.getAttribute("data-anchor")).toBe("corner");
    expect(dialog.style.width).toBe("40rem");
    expect(dialog.style.height).toBe("30rem");
  });

  it("anchors to the bottom-right corner, the mirror of `corner`", () => {
    render(
      <Dialog
        open
        titleId="t2"
        anchor="corner-end"
        size={{ width: "35rem", height: "22rem" }}
        onClose={() => undefined}
      >
        <h2 id="t2">Step peek</h2>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Step peek" });
    expect(dialog.getAttribute("data-anchor")).toBe("corner-end");
    expect(dialog.style.width).toBe("35rem");
    expect(dialog.style.height).toBe("22rem");
  });
});

describe("Escape in a Dialog", () => {
  const pressEscape = () => fireEvent.keyDown(screen.getByRole("button", { name: "Inside" }), { key: "Escape" });

  it("is taken over on the key, so that a host that stays open is not overruled by a second one", () => {
    const onClose = vi.fn();
    render(
      <Dialog open titleId="stays" onClose={onClose}>
        <h2 id="stays">Stays</h2>
        <button type="button">Inside</button>
      </Dialog>,
    );

    const isNotPrevented = pressEscape();

    expect(isNotPrevented).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is left alone when something inside already used it", () => {
    const onClose = vi.fn();
    render(
      <Dialog open titleId="used" onClose={onClose}>
        <h2 id="used">Used</h2>
        <button type="button" onKeyDown={(event) => event.preventDefault()}>
          Inside
        </button>
      </Dialog>,
    );

    pressEscape();

    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the inner one of two nested dialogs", () => {
    const onCloseOuter = vi.fn();
    const onCloseInner = vi.fn();
    render(
      <Dialog open titleId="outer" onClose={onCloseOuter}>
        <h2 id="outer">Outer</h2>
        <Dialog open titleId="inner" onClose={onCloseInner}>
          <h2 id="inner">Inner</h2>
          <button type="button">Inside</button>
        </Dialog>
      </Dialog>,
    );

    pressEscape();

    expect(onCloseInner).toHaveBeenCalledOnce();
    expect(onCloseOuter).not.toHaveBeenCalled();
  });
});

describe("what a Dialog leaves to the browser and to what is inside it", () => {
  function draw(onClose: () => void) {
    render(
      <Dialog open titleId="holds" onClose={onClose}>
        <h2 id="holds">Holds</h2>
        <input type="search" aria-label="Find" />
        <input type="file" aria-label="Attach" />
      </Dialog>,
    );
    return screen.getByRole("searchbox", { name: "Find" });
  }

  it("leaves a search field with text its Escape, to be emptied, and takes it once empty", () => {
    const onClose = vi.fn();
    const find = draw(onClose);
    fireEvent.change(find, { target: { value: "abc" } });

    expect(fireEvent.keyDown(find, { key: "Escape" })).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.change(find, { target: { value: "" } });
    fireEvent.keyDown(find, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not take the Escape that cancels a composition", () => {
    const onClose = vi.fn();
    const find = draw(onClose);

    expect(fireEvent.keyDown(find, { key: "Escape", isComposing: true })).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close when a file chooser inside it is left without choosing", () => {
    const onClose = vi.fn();
    draw(onClose);

    fireEvent(screen.getByLabelText("Attach"), new Event("cancel", { bubbles: true, cancelable: true }));

    expect(onClose).not.toHaveBeenCalled();
  });
});
