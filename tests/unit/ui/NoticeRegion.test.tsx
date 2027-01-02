// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoticeCenter } from "../../../src/core";
import { PAUSE_REASONS } from "../../../src/core/notice-center";
import { DEFAULT_NOTICE_LABELS, NoticeRegion } from "../../../src/ui";
import { ManualTime } from "../../support/manual-time";
import { PageWatch } from "../../support/page-watch";

/** Stands in for `dialog:modal`, which jsdom cannot tell from a dialog that is merely open. */
const hasOpenDialog = () => document.querySelector("dialog[open]") !== null;

/** Calls back inside every commit it is drawn in, after the layout effects of what comes before it and ahead of any passive effect. */
function CommitProbe({ onCommit }: { onCommit(): void }) {
  useLayoutEffect(onCommit);
  return <></>;
}

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(document, "hidden");
});

describe("NoticeRegion", () => {
  it("is a named landmark whose two live regions exist, empty, before any notice", () => {
    render(<NoticeRegion center={new NoticeCenter()} />);

    const region = screen.getByRole("region", { name: "Notifications (F8)" });
    expect(region.tagName).toBe("SECTION");
    expect(within(region).getByRole("status").textContent).toBe("");
    expect(within(region).getByRole("alert").textContent).toBe("");
    expect(within(region).queryAllByRole("listitem")).toEqual([]);
  });

  it("shows a success notice in the list and announces it politely", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);

    act(() => void center.notify({ tone: "success", title: "Export ready", detail: "42 rows" }));

    const item = screen.getByRole("listitem");
    expect(item.getAttribute("data-tone")).toBe("success");
    expect(within(item).getByText("Export ready")).toBeTruthy();
    expect(within(item).getByText("42 rows")).toBeTruthy();
    expect(within(item).getByText("Success")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Success: Export ready. 42 rows");
    expect(screen.getByRole("alert").textContent).toBe("");
  });

  it.each([
    ["info", "Info: Saved"],
    ["warning", "Warning: Saved"],
  ] as const)("announces a %s notice politely too", (tone, announcement) => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);

    act(() => void center.notify({ tone, title: "Saved" }));

    expect(screen.getByRole("status").textContent).toBe(announcement);
    expect(screen.getByRole("alert").textContent).toBe("");
  });

  it("announces an error ahead of everything else", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);

    act(() => void center.notify({ tone: "error", title: "Export failed" }));

    expect(screen.getByRole("listitem").getAttribute("data-tone")).toBe("error");
    expect(screen.getByRole("alert").textContent).toBe("Error: Export failed");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("keeps the visible list out of the live regions, so the controls are never read aloud", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);

    act(() => void center.notify({ tone: "error", title: "Export failed" }));

    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    expect(list.closest("[role='status'], [role='alert'], [aria-live]")).toBeNull();
    expect(within(screen.getByRole("alert")).queryByRole("button")).toBeNull();
  });

  it("announces a notice raised before the region was mounted, into a region that already existed", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "success", title: "Export ready" });

    render(<NoticeRegion center={center} />);

    expect(screen.getByRole("listitem")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Success: Export ready");
  });

  it("leaves the focus where the person was working", () => {
    const center = new NoticeCenter();
    render(
      <>
        <input aria-label="Name" />
        <NoticeRegion center={center} />
      </>,
    );
    const input = screen.getByRole("textbox", { name: "Name" });
    input.focus();

    act(
      () =>
        void center.notify({ tone: "error", title: "Export failed", action: { label: "Retry", onSelect: vi.fn() } }),
    );

    expect(document.activeElement).toBe(input);
  });

  it("shows markup in a notice as the literal text it is", () => {
    const center = new NoticeCenter();
    const view = render(<NoticeRegion center={center} />);

    act(() => void center.notify({ tone: "info", title: "<b>x</b>", detail: "<img src=x onerror=alert(1)>" }));

    expect(screen.getByText("<b>x</b>")).toBeTruthy();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(view.container.querySelector("b, img")).toBeNull();
  });

  it("tells the product when the action is chosen, then closes the notice", () => {
    const center = new NoticeCenter();
    const onSelect = vi.fn(() => expect(center.getSnapshot().visible).toHaveLength(1));
    render(<NoticeRegion center={center} />);
    act(() => void center.notify({ tone: "success", title: "Export ready", action: { label: "Open", onSelect } }));

    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(center.getSnapshot().visible).toEqual([]);
  });

  it("offers the action as a native button, which the keyboard reaches and Enter or Space activates", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    act(
      () =>
        void center.notify({ tone: "success", title: "Export ready", action: { label: "Open", onSelect: vi.fn() } }),
    );

    const action = screen.getByRole("button", { name: "Open" });
    action.focus();

    expect(action.tagName).toBe("BUTTON");
    expect(action.getAttribute("type")).toBe("button");
    expect(action.tabIndex).toBe(0);
    expect(document.activeElement).toBe(action);
  });

  it("closes only the notice whose close button is pressed", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    act(() => {
      center.notify({ tone: "info", title: "First" });
      center.notify({ tone: "info", title: "Second" });
    });
    const [first] = screen.getAllByRole("listitem");
    if (!first) throw new Error("no notice shown");

    fireEvent.click(within(first).getByRole("button", { name: "Close" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Second")).toBeTruthy();
    expect(screen.queryByText("First")).toBeNull();
  });

  it("names each close button after its notice, so two of them do not sound alike", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    act(() => void center.notify({ tone: "info", title: "First" }));

    const close = screen.getByRole("button", { name: "Close" });
    const describedBy = close.getAttribute("aria-describedby") ?? "";

    expect(document.getElementById(describedBy)?.textContent).toBe("First");
  });

  it("speaks English until the consumer passes its own labels", () => {
    expect(DEFAULT_NOTICE_LABELS).toMatchObject({
      region: "Notifications",
      close: "Close",
      tones: { info: "Info", success: "Success", warning: "Warning", error: "Error" },
    });
    const center = new NoticeCenter();
    const tones = { info: "Información", success: "Hecho", warning: "Aviso", error: "Fallo" };
    render(<NoticeRegion center={center} labels={{ region: "Avisos", close: "Cerrar", tones }} />);

    act(() => void center.notify({ tone: "success", title: "Listo" }));

    expect(screen.getByRole("region", { name: "Avisos (F8)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeTruthy();
    expect(within(screen.getByRole("listitem")).getByText("Hecho")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Hecho: Listo");
  });

  it("keeps the default of a label the consumer leaves out", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} labels={{ close: "Cerrar" }} />);

    act(() => void center.notify({ tone: "info", title: "Listo" }));

    expect(screen.getByRole("region", { name: "Notifications (F8)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeTruthy();
  });

  it("draws nothing in a second region on the same centre, so nothing is shown or announced twice", () => {
    const center = new NoticeCenter();
    render(
      <>
        <NoticeRegion center={center} />
        <div data-testid="second">
          <NoticeRegion center={center} />
        </div>
      </>,
    );

    act(() => void center.notify({ tone: "error", title: "Export failed" }));

    expect(screen.getByTestId("second").childNodes).toHaveLength(0);
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("gives the centre's region up when it unmounts", () => {
    const center = new NoticeCenter();
    const view = render(<NoticeRegion center={center} />);
    expect(center.getSnapshot().regionOwner).not.toBeNull();

    view.unmount();

    expect(center.getSnapshot().regionOwner).toBeNull();
  });

  it("takes over in the second region when the first one unmounts, and announces what is on show", () => {
    const center = new NoticeCenter();
    const first = render(<NoticeRegion center={center} />);
    render(
      <div data-testid="second">
        <NoticeRegion center={center} />
      </div>,
    );
    act(() => void center.notify({ tone: "error", title: "Export failed" }));

    first.unmount();

    const second = screen.getByTestId("second");
    expect(within(second).getByRole("region", { name: "Notifications (F8)" })).toBeTruthy();
    expect(within(second).getAllByRole("listitem")).toHaveLength(1);
    expect(within(second).getByRole("alert").textContent).toBe("Error: Export failed");
  });

  it("builds the announcement with the consumer's own wording", () => {
    const center = new NoticeCenter();
    const announce = (toneLabel: string, title: string, detail?: string) => [toneLabel, title, detail].join(" | ");
    render(<NoticeRegion center={center} labels={{ announce }} />);

    act(() => void center.notify({ tone: "success", title: "Export ready", detail: "42 rows" }));

    expect(screen.getByRole("status").textContent).toBe("Success | Export ready | 42 rows");
  });

  it.each([
    ["success", "status"],
    ["error", "alert"],
  ] as const)("stops announcing a %s notice once it is dismissed", (tone, role) => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    let id = "";
    act(() => {
      id = center.notify({ tone, title: "Export" });
    });
    expect(screen.getByRole(role).textContent).not.toBe("");

    act(() => center.dismiss(id));

    expect(screen.getByRole(role).textContent).toBe("");
  });

  it("announces a notice again, with its new text, when its id is raised again", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    act(() => void center.notify({ id: "export", tone: "info", title: "Exporting" }));

    act(() => void center.notify({ id: "export", tone: "success", title: "Export ready" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Export ready")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Success: Export ready");
  });

  it("leaves the notice open when its action fails", () => {
    const center = new NoticeCenter();
    const failure = new Error("action failed");
    const reported: unknown[] = [];
    const keepReport = (event: ErrorEvent) => {
      event.preventDefault();
      reported.push(event.error);
    };
    window.addEventListener("error", keepReport);
    render(<NoticeRegion center={center} />);
    const onSelect = () => {
      throw failure;
    };
    act(() => void center.notify({ tone: "error", title: "Export failed", action: { label: "Retry", onSelect } }));

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    window.removeEventListener("error", keepReport);

    expect(reported).toEqual([failure]);
    expect(screen.getByRole("listitem")).toBeTruthy();
    expect(center.getSnapshot().visible).toHaveLength(1);
  });

  it("closes the notice only once an asynchronous action has finished", async () => {
    const center = new NoticeCenter();
    let finish = () => {};
    const onSelect = () => new Promise<void>((resolve) => (finish = resolve));
    render(<NoticeRegion center={center} />);
    act(() => void center.notify({ tone: "error", title: "Export failed", action: { label: "Retry", onSelect } }));

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(center.getSnapshot().visible).toHaveLength(1);
    await act(async () => finish());

    expect(screen.queryByRole("listitem")).toBeNull();
    expect(center.getSnapshot().visible).toEqual([]);
  });

  it("reports an asynchronous action that fails and leaves the notice open", async () => {
    const center = new NoticeCenter();
    const failure = new Error("action failed");
    const reportError = vi.fn();
    vi.stubGlobal("reportError", reportError);
    render(<NoticeRegion center={center} />);
    const onSelect = () => Promise.reject(failure);
    act(() => void center.notify({ tone: "error", title: "Export failed", action: { label: "Retry", onSelect } }));

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    vi.unstubAllGlobals();

    expect(reportError).toHaveBeenCalledWith(failure);
    expect(screen.getByRole("listitem")).toBeTruthy();
    expect(center.getSnapshot().visible).toHaveLength(1);
  });

  it("announces each notice once, however often the region is drawn again", () => {
    const center = new NoticeCenter();
    const view = render(<NoticeRegion center={center} />);
    act(() => void center.notify({ tone: "success", title: "First" }));
    const announced = screen.getByRole("status").firstChild;

    view.rerender(<NoticeRegion center={center} labels={{ close: "Cerrar" }} />);
    view.rerender(<NoticeRegion center={center} />);

    expect(screen.getByRole("status").firstChild).toBe(announced);
    expect(screen.getByRole("status").textContent).toBe("Success: First");
  });

  it("announces only the new notice when another arrives, never the earlier one again", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    act(() => void center.notify({ tone: "success", title: "First" }));

    act(() => void center.notify({ tone: "info", title: "Second" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("status").textContent).toBe("Info: Second");
  });

  it("does not announce again the notices that stay when one is closed", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);
    let first = "";
    act(() => {
      first = center.notify({ tone: "error", title: "First" });
    });
    act(() => void center.notify({ tone: "error", title: "Second" }));
    const announced = screen.getByRole("alert").firstChild;

    act(() => center.dismiss(first));

    expect(screen.getByRole("alert").firstChild).toBe(announced);
    expect(screen.getByRole("alert").textContent).toBe("Error: Second");
  });

  describe("time to read", () => {
    it("takes an info notice away when its duration has passed", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      act(() => time.advance(5999));
      expect(screen.getByRole("listitem")).toBeTruthy();
      act(() => time.advance(1));

      expect(screen.queryByRole("listitem")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("keeps a notice while the pointer is on a notice, and gives it the time it had left afterwards", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));
      act(() => time.advance(2000));

      fireEvent.pointerEnter(screen.getByRole("listitem"));
      act(() => time.advance(60_000));
      expect(screen.getByRole("listitem")).toBeTruthy();
      fireEvent.pointerLeave(screen.getByRole("listitem"));
      act(() => time.advance(3999));
      expect(screen.getByRole("listitem")).toBeTruthy();
      act(() => time.advance(1));

      expect(screen.queryByRole("listitem")).toBeNull();
    });

    it("keeps a notice while the focus is in the region, also when it moves from one control to another inside", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => {
        center.notify({ tone: "info", title: "First" });
        center.notify({ tone: "info", title: "Second" });
      });
      const [firstClose, secondClose] = screen.getAllByRole("button", { name: "Close" });

      act(() => firstClose?.focus());
      act(() => time.advance(60_000));
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      const listener = vi.fn();
      center.subscribe(listener);
      act(() => secondClose?.focus());
      expect(listener).not.toHaveBeenCalled();
      act(() => time.advance(60_000));
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      act(() => screen.getByRole("textbox", { name: "Name" }).focus());
      act(() => time.advance(6000));

      expect(screen.queryByRole("listitem")).toBeNull();
    });

    it("keeps a notice while the page is hidden, and lets it go once the person is back", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      fireEvent(document, new Event("visibilitychange"));
      act(() => time.advance(60_000));
      expect(screen.getByRole("listitem")).toBeTruthy();
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      fireEvent(document, new Event("visibilitychange"));
      act(() => time.advance(6000));

      expect(screen.queryByRole("listitem")).toBeNull();
    });

    it("keeps a notice raised while the page was already hidden when the region was mounted", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      act(() => time.advance(60_000));

      expect(screen.getByRole("listitem")).toBeTruthy();
    });

    it.each(["pointer", "focus", "hidden", "modal"] as const)(
      "takes back its %s pause when it unmounts",
      async (reason) => {
        const time = new ManualTime();
        const center = new NoticeCenter(time);
        const page = render(<dialog />);
        const view = render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
        act(() => void center.notify({ tone: "info", title: "Saved" }));
        const pauses = {
          pointer: () => fireEvent.pointerEnter(screen.getByRole("listitem")),
          focus: () => screen.getByRole("button", { name: "Close" }).focus(),
          hidden: () => {
            Object.defineProperty(document, "hidden", { configurable: true, value: true });
            fireEvent(document, new Event("visibilitychange"));
          },
          modal: () => page.rerender(<dialog open />),
        };
        await act(async () => void pauses[reason]());

        expect(time.pendingDelays).toEqual([]);

        view.unmount();
        center.claimRegion({});

        expect(time.pendingDelays).toEqual([6000]);
      },
    );
  });

  describe("pauses it owns", () => {
    it("leaves in place, when it unmounts, a pause the product holds for the same reason", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const product = {};
      const view = render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));
      fireEvent.pointerEnter(screen.getByRole("listitem"));
      act(() => screen.getByRole("button", { name: "Close" }).focus());
      act(() => {
        for (const reason of PAUSE_REASONS) center.pause(reason, product);
      });

      view.unmount();
      center.claimRegion({});

      expect(time.pendingDelays).toEqual([]);
      for (const reason of PAUSE_REASONS) center.resume(reason, product);
      expect(time.pendingDelays).toEqual([6000]);
    });

    it("keeps the pause of the region that takes over when the one before it unmounts", async () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const page = render(<dialog open />);
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      const first = render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      first.unmount();
      expect(time.pendingDelays).toEqual([]);
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      fireEvent(document, new Event("visibilitychange"));
      expect(time.pendingDelays).toEqual([]);
      await act(async () => page.unmount());

      expect(time.pendingDelays).toEqual([6000]);
    });
  });

  describe("under a modal dialog", () => {
    it("holds back a notice that arrives while a modal dialog is open, without letting its time run", async () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const page = render(<dialog />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      await act(async () => page.rerender(<dialog open />));

      act(() => void center.notify({ tone: "info", title: "Saved" }));
      act(() => time.advance(60_000));

      expect(screen.queryByRole("listitem")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("");
      expect(center.getSnapshot().visible).toHaveLength(1);
    });

    it("shows and announces what it held back once the dialog closes", async () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const page = render(<dialog />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      await act(async () => page.rerender(<dialog open />));
      act(() => {
        center.notify({ tone: "info", title: "Saved" });
        center.notify({ tone: "error", title: "Export failed" });
      });

      await act(async () => page.rerender(<dialog />));

      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      expect(screen.getByRole("status").textContent).toBe("Info: Saved");
      expect(screen.getByRole("alert").textContent).toBe("Error: Export failed");
      expect(time.pendingDelays).toEqual([6000]);
    });

    it("keeps on show what was there before the dialog opened, and does not announce it again when it closes", async () => {
      const center = new NoticeCenter(new ManualTime());
      const page = render(<dialog />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      const announced = screen.getByRole("alert").firstChild;

      await act(async () => page.rerender(<dialog open />));
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
      await act(async () => page.rerender(<dialog />));

      expect(screen.getByRole("alert").firstChild).toBe(announced);
    });

    it("holds back what was raised before it was mounted under a dialog that was already open", async () => {
      const center = new NoticeCenter(new ManualTime());
      center.notify({ tone: "success", title: "Export ready" });
      const page = render(<dialog open />);
      const watch = new PageWatch();

      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      expect(watch.stop()).not.toContain("Export ready");
      expect(screen.queryByRole("listitem")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("");
      await act(async () => page.rerender(<dialog />));

      expect(screen.getByRole("status").textContent).toBe("Success: Export ready");
    });

    it("holds back a notice raised in the same task that opens the dialog", async () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<dialog data-testid="dialog" />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);

      const watch = new PageWatch();

      // Opened by hand, as `showModal()` does: at once, with no render in between. A closed dialog has no role to find it by.
      act(() => {
        screen.getByTestId("dialog").setAttribute("open", "");
        center.notify({ tone: "info", title: "Saved" });
      });
      expect(screen.queryByRole("listitem")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("");
      await act(async () => undefined);

      expect(watch.stop()).not.toContain("Saved");
      expect(screen.queryByRole("listitem")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("");
      expect(time.pendingDelays).toEqual([]);
    });

    it("holds back a notice raised in the same task just before the dialog opens", () => {
      const center = new NoticeCenter(new ManualTime());
      render(<dialog data-testid="dialog" />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      const watch = new PageWatch();

      act(() => {
        center.notify({ tone: "info", title: "Saved" });
        screen.getByTestId("dialog").setAttribute("open", "");
      });

      expect(watch.stop()).not.toContain("Saved");
      expect(screen.queryByRole("listitem")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("stops the time in the very commit that sees the dialog, before any timer can fire", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const fireTimerOnceOpen = () => {
        if (hasOpenDialog()) time.advance(6000);
      };
      render(<dialog data-testid="dialog" />);
      const view = render(
        <>
          <NoticeRegion center={center} modalDetector={hasOpenDialog} />
          <CommitProbe onCommit={fireTimerOnceOpen} />
        </>,
      );
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      screen.getByTestId("dialog").setAttribute("open", "");
      view.rerender(
        <>
          <NoticeRegion center={center} modalDetector={hasOpenDialog} />
          <CommitProbe onCommit={fireTimerOnceOpen} />
        </>,
      );

      expect(center.getSnapshot().visible).toHaveLength(1);
      expect(screen.getByRole("listitem")).toBeTruthy();
    });

    it("notices a dialog that enters the page already open", async () => {
      const center = new NoticeCenter(new ManualTime());
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);

      await act(async () => void render(<dialog open />));
      act(() => void center.notify({ tone: "success", title: "Export ready" }));

      expect(screen.queryByRole("listitem")).toBeNull();
    });

    it("notices a dialog that leaves the page while still open", async () => {
      const center = new NoticeCenter(new ManualTime());
      const page = render(<dialog open />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      act(() => void center.notify({ tone: "success", title: "Export ready" }));

      await act(async () => page.unmount());

      expect(screen.getByRole("listitem")).toBeTruthy();
      expect(screen.getByRole("status").textContent).toBe("Success: Export ready");
    });

    it("looks for a modal dialog itself when it is given no detector", async () => {
      const center = new NoticeCenter(new ManualTime());
      render(<NoticeRegion center={center} />);

      await act(async () => void render(<dialog open />));
      act(() => void center.notify({ tone: "success", title: "Export ready" }));

      expect(screen.getByRole("listitem")).toBeTruthy();
    });
  });

  describe("keyboard", () => {
    it("says its hotkey in its name and takes the focus to the latest notice when it is pressed", () => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ tone: "error", title: "Latest" });
      });
      screen.getByRole("textbox", { name: "Name" }).focus();

      const isLeftToTheBrowser = fireEvent.keyDown(document.activeElement ?? document.body, { key: "F8" });

      expect(screen.getByRole("region", { name: "Notifications (F8)" })).toBeTruthy();
      expect(document.activeElement).toBe(screen.getAllByRole("listitem")[1]);
      expect(isLeftToTheBrowser).toBe(false);
    });

    it("answers to the hotkey the consumer chooses, and no longer to F8", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} hotkey="F6" />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));

      fireEvent.keyDown(document.body, { key: "F8" });
      expect(document.activeElement).toBe(document.body);
      fireEvent.keyDown(document.body, { key: "F6" });

      expect(screen.getByRole("region", { name: "Notifications (F6)" })).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole("listitem"));
    });

    it("leaves the focus alone, and the key to the browser, when the hotkey is pressed and there is no notice", () => {
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={new NoticeCenter()} />
        </>,
      );
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();

      const isLeftToTheBrowser = fireEvent.keyDown(input, { key: "F8" });

      expect(document.activeElement).toBe(input);
      expect(isLeftToTheBrowser).toBe(true);
    });

    it("stops answering to a hotkey the consumer has replaced", () => {
      const center = new NoticeCenter();
      const view = render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));

      view.rerender(<NoticeRegion center={center} hotkey="F6" />);
      fireEvent.keyDown(document.body, { key: "F8" });

      expect(document.activeElement).toBe(document.body);
    });

    it("closes with Escape the notice that has the focus, and moves the focus to the one that takes its place", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ tone: "error", title: "Second" });
        center.notify({ tone: "error", title: "Third" });
      });
      const second = screen.getAllByRole("listitem")[1];
      if (!second) throw new Error("no second notice shown");
      act(() => second.focus());

      fireEvent.keyDown(second, { key: "Escape" });

      expect(screen.queryByText("Second")).toBeNull();
      expect(document.activeElement).toBe(screen.getAllByRole("listitem")[1]);
      expect(document.activeElement?.textContent).toContain("Third");
    });

    it("moves the focus to the notice before when the one closed was the latest", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ tone: "error", title: "Latest" });
      });
      fireEvent.keyDown(document.body, { key: "F8" });

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      expect(document.activeElement).toBe(screen.getByRole("listitem"));
      expect(document.activeElement?.textContent).toContain("First");
    });

    it("closes with Escape from a control inside the notice too", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      act(
        () =>
          void center.notify({ tone: "error", title: "Export failed", action: { label: "Retry", onSelect: vi.fn() } }),
      );
      const action = screen.getByRole("button", { name: "Retry" });
      act(() => action.focus());

      fireEvent.keyDown(action, { key: "Escape" });

      expect(screen.queryByRole("listitem")).toBeNull();
    });

    it("gives the focus back to where it was when the last notice is closed, and lets time run again", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });

      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });

      expect(document.activeElement).toBe(input);
      act(() => void center.notify({ tone: "info", title: "Saved" }));
      expect(time.pendingDelays).toEqual([6000]);
    });

    it("takes the focus to the region, never to the page's start, when where it was is gone", () => {
      const center = new NoticeCenter();
      const view = render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });
      view.rerender(
        <>
          {null}
          <NoticeRegion center={center} />
        </>,
      );

      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });

      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Notifications (F8)" }));
    });

    it("takes the focus to the region when it entered from nowhere", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      fireEvent.keyDown(document.body, { key: "F8" });

      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });

      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Notifications (F8)" }));
    });

    it("moves the focus the same way when the close button is pressed", () => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ tone: "error", title: "Second" });
      });
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      const [firstClose] = screen.getAllByRole("button", { name: "Close" });
      if (!firstClose) throw new Error("no notice shown");
      act(() => firstClose.focus());

      fireEvent.click(firstClose);
      expect(document.activeElement).toBe(screen.getByRole("listitem"));
      const lastClose = screen.getByRole("button", { name: "Close" });
      act(() => lastClose.focus());
      fireEvent.click(lastClose);

      expect(document.activeElement).toBe(input);
    });

    it.each([
      ["dismisses it", (center: NoticeCenter) => center.dismiss("export")],
      ["clears the notices", (center: NoticeCenter) => center.clear()],
    ] as const)("gives the focus back to where it was when the product %s under the focus", (_how, withdraw) => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ id: "export", tone: "error", title: "Export failed" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });

      act(() => withdraw(center));

      expect(document.activeElement).toBe(input);
    });

    it("moves the focus to the next notice when the product dismisses the one that has it", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ id: "export", tone: "error", title: "Latest" });
      });
      fireEvent.keyDown(document.body, { key: "F8" });

      act(() => center.dismiss("export"));

      expect(document.activeElement).toBe(screen.getByRole("listitem"));
    });

    it("gives the focus back to where it was when the notice that has it expires", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ tone: "info", title: "Saved" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });
      // Only the product can let a notice expire under the focus: the region pauses for it.
      act(() => center.resume("focus", center.getSnapshot().regionOwner ?? {}));

      act(() => time.advance(6000));

      expect(screen.queryByRole("listitem")).toBeNull();
      expect(document.activeElement).toBe(input);
    });

    it("leaves the focus alone when a notice it is not on goes away", () => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ id: "export", tone: "error", title: "Export failed" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });
      act(() => input.focus());

      act(() => center.dismiss("export"));
      act(() => void center.notify({ tone: "error", title: "Another" }));

      expect(document.activeElement).toBe(input);
    });
  });

  describe("focus through a takeover", () => {
    it("moves the focus to the same notice in the region that takes over, and remembers where it came from", () => {
      const center = new NoticeCenter();
      render(<input aria-label="Name" />);
      const first = render(<NoticeRegion center={center} />);
      const second = render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ tone: "error", title: "Latest" });
      });
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });

      first.unmount();

      const [earlier, latest] = within(second.container).getAllByRole("listitem");
      expect(document.activeElement).toBe(latest);
      fireEvent.keyDown(latest ?? document.body, { key: "Escape" });
      expect(document.activeElement).toBe(earlier);
      fireEvent.keyDown(earlier ?? document.body, { key: "Escape" });
      expect(document.activeElement).toBe(input);
    });

    it("holds the time for the focus it took over", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const first = render(<NoticeRegion center={center} />);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));
      fireEvent.keyDown(document.body, { key: "F8" });

      first.unmount();

      expect(time.pendingDelays).toEqual([]);
    });

    it("moves the focus to the region that takes over when it was on the region itself", () => {
      const center = new NoticeCenter();
      const first = render(<NoticeRegion center={center} />);
      const second = render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      fireEvent.keyDown(document.body, { key: "F8" });
      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });
      expect(document.activeElement).toBe(screen.getByRole("region"));

      first.unmount();

      expect(document.activeElement).toBe(within(second.container).getByRole("region"));
    });

    it("gives the focus back to where it was when the region unmounts and none takes over", () => {
      const center = new NoticeCenter();
      render(<input aria-label="Name" />);
      const view = render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });

      view.unmount();

      expect(document.activeElement).toBe(input);
    });

    it("does not take the focus when it mounts long after a region that had it is gone", () => {
      const center = new NoticeCenter();
      const view = render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      fireEvent.keyDown(document.body, { key: "F8" });
      view.unmount();
      render(<input aria-label="Name" />);
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();

      render(<NoticeRegion center={center} />);

      expect(document.activeElement).toBe(input);
    });

    it("hands the focus over once, not again at a later takeover", () => {
      const center = new NoticeCenter();
      render(<input aria-label="Name" />);
      const first = render(<NoticeRegion center={center} />);
      const second = render(<NoticeRegion center={center} />);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      fireEvent.keyDown(document.body, { key: "F8" });
      first.unmount();
      const input = screen.getByRole("textbox", { name: "Name" });
      act(() => input.focus());

      second.unmount();

      expect(document.activeElement).toBe(input);
    });

    it("leaves the focus alone in a takeover when the region that left did not have it", () => {
      const center = new NoticeCenter();
      render(<input aria-label="Name" />);
      const first = render(<NoticeRegion center={center} />);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();

      first.unmount();

      expect(document.activeElement).toBe(input);
    });
  });

  describe("a burst of notices", () => {
    it("draws and announces only the notices the centre shows, never the ones that wait", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      const watch = new PageWatch();

      act(() => {
        for (let count = 1; count <= 20; count += 1) center.notify({ tone: "error", title: `Notice ${count}.` });
      });

      expect(screen.getAllByRole("listitem")).toHaveLength(3);
      expect(screen.getByRole("alert").textContent).toBe("Error: Notice 1.Error: Notice 2.Error: Notice 3.");
      const everInThePage = watch.stop();
      const waiting = Array.from({ length: 17 }, (_unused, place) => `Notice ${place + 4}.`);
      expect(waiting.filter((title) => everInThePage.includes(title))).toEqual([]);
      expect(everInThePage).toContain("Notice 3.");
    });

    it("draws and announces the next notice, and only that one, when one is closed", () => {
      const center = new NoticeCenter();
      render(<NoticeRegion center={center} />);
      act(() => {
        for (let count = 1; count <= 20; count += 1) center.notify({ tone: "error", title: `Notice ${count}.` });
      });
      const [firstClose] = screen.getAllByRole("button", { name: "Close" });
      if (!firstClose) throw new Error("no notice shown");

      fireEvent.click(firstClose);

      expect(screen.getAllByRole("listitem").map((item) => within(item).getByText(/^Notice/).textContent)).toEqual([
        "Notice 2.",
        "Notice 3.",
        "Notice 4.",
      ]);
      expect(screen.getByRole("alert").textContent).toBe("Error: Notice 4.");
    });
  });

  describe("focus the person moved away", () => {
    it.each([
      ["dismisses it", (center: NoticeCenter) => center.dismiss("export")],
      ["clears the notices", (center: NoticeCenter) => center.clear()],
    ] as const)(
      "leaves the focus on the page's background, where the person put it, when the product later %s",
      (_how, withdraw) => {
        const center = new NoticeCenter();
        render(
          <>
            <input aria-label="Name" />
            <NoticeRegion center={center} />
          </>,
        );
        act(() => void center.notify({ id: "export", tone: "error", title: "Export failed" }));
        const input = screen.getByRole("textbox", { name: "Name" });
        input.focus();
        fireEvent.keyDown(input, { key: "F8" });
        act(() => screen.getByRole("listitem").blur());

        act(() => withdraw(center));

        expect(document.activeElement).toBe(document.body);
      },
    );

    it("leaves the focus on the page's background when the notice it had left expires", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ tone: "info", title: "Saved" }));
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      fireEvent.keyDown(input, { key: "F8" });
      act(() => screen.getByRole("listitem").blur());

      act(() => time.advance(6000));

      expect(screen.queryByRole("listitem")).toBeNull();
      expect(document.activeElement).toBe(document.body);
    });

    it("forgets where the focus came from once the focus has left the region for somewhere else", () => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <input aria-label="Other" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      const name = screen.getByRole("textbox", { name: "Name" });
      const other = screen.getByRole("textbox", { name: "Other" });
      name.focus();
      fireEvent.keyDown(name, { key: "F8" });
      act(() => other.focus());
      act(() => other.blur());
      fireEvent.keyDown(document.body, { key: "F8" });

      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });

      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Notifications (F8)" }));
    });

    it("forgets where the focus came from once it has given the focus back there", () => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => void center.notify({ tone: "error", title: "First" }));
      const name = screen.getByRole("textbox", { name: "Name" });
      name.focus();
      fireEvent.keyDown(name, { key: "F8" });
      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });
      expect(document.activeElement).toBe(name);
      act(() => name.blur());
      act(() => void center.notify({ tone: "error", title: "Second" }));
      fireEvent.keyDown(document.body, { key: "F8" });

      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });

      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Notifications (F8)" }));
    });

    it("keeps where the focus came from while it moves from one notice to the next as they close", () => {
      const center = new NoticeCenter();
      render(
        <>
          <input aria-label="Name" />
          <NoticeRegion center={center} />
        </>,
      );
      act(() => {
        center.notify({ tone: "error", title: "First" });
        center.notify({ tone: "error", title: "Second" });
      });
      const name = screen.getByRole("textbox", { name: "Name" });
      name.focus();
      fireEvent.keyDown(name, { key: "F8" });

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      expect(document.activeElement).toBe(name);
    });

    it("leaves the focus at the page's start when the only region unmounts and that is where the focus came from", () => {
      const center = new NoticeCenter();
      const view = render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      fireEvent.keyDown(document.body, { key: "F8" });
      expect(document.activeElement).toBe(screen.getByRole("listitem"));

      view.unmount();

      expect(document.activeElement).toBe(document.body);
    });
  });

  describe("what the pointer is on inside the region", () => {
    it("holds the time when the pointer is on a part inside a notice", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      fireEvent.pointerOver(within(screen.getByRole("listitem")).getByRole("button", { name: "Close" }));

      expect(time.pendingDelays).toEqual([]);
    });

    it("lets time run when the pointer is over the list but on no notice", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "info", title: "Saved" }));

      fireEvent.pointerOver(screen.getByRole("list"));

      expect(time.pendingDelays).toEqual([6000]);
    });

    it("lets time run when the browser reports the list under the pointer after the notice there is closed", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "info", title: "First" });
        center.notify({ tone: "info", title: "Second" });
      });
      const [first] = screen.getAllByRole("listitem");
      if (!first) throw new Error("no notice shown");
      fireEvent.pointerEnter(first);
      fireEvent.click(within(first).getByRole("button", { name: "Close" }));

      fireEvent.pointerOver(screen.getByRole("list"));

      expect(time.pendingDelays).toEqual([6000]);
    });
  });

  describe("the pointer on a notice that goes away", () => {
    it("lets time run again when the notice under the pointer is closed, as no pointer leaves it", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "info", title: "First" });
        center.notify({ tone: "info", title: "Second" });
      });
      const [first] = screen.getAllByRole("listitem");
      if (!first) throw new Error("no notice shown");
      fireEvent.pointerEnter(first);
      expect(time.pendingDelays).toEqual([]);

      fireEvent.click(within(first).getByRole("button", { name: "Close" }));

      expect(time.pendingDelays).toEqual([6000]);
    });

    it("keeps the time held when another notice goes away while the pointer stays on one", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      render(<NoticeRegion center={center} />);
      act(() => {
        center.notify({ tone: "info", title: "First" });
        center.notify({ id: "other", tone: "info", title: "Second" });
      });
      const [first] = screen.getAllByRole("listitem");
      if (!first) throw new Error("no notice shown");
      fireEvent.pointerEnter(first);

      act(() => center.dismiss("other"));

      expect(time.pendingDelays).toEqual([]);
    });
  });

  describe("keys it must not take", () => {
    it.each(["shiftKey", "ctrlKey", "altKey", "metaKey"] as const)(
      "leaves the hotkey to the browser when %s is held",
      (modifier) => {
        const center = new NoticeCenter();
        render(<NoticeRegion center={center} />);
        act(() => void center.notify({ tone: "error", title: "Export failed" }));

        const isLeftToTheBrowser = fireEvent.keyDown(document.body, { key: "F8", [modifier]: true });

        expect(document.activeElement).toBe(document.body);
        expect(isLeftToTheBrowser).toBe(true);
      },
    );

    it("does not answer to the hotkey while a modal dialog is open, as nothing outside it can take the focus", async () => {
      const center = new NoticeCenter();
      const page = render(<dialog />);
      render(<NoticeRegion center={center} modalDetector={hasOpenDialog} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));
      await act(async () => page.rerender(<dialog open />));

      const isLeftToTheBrowser = fireEvent.keyDown(document.body, { key: "F8" });

      expect(document.activeElement).toBe(document.body);
      expect(isLeftToTheBrowser).toBe(true);
    });

    it("keeps the Escape that closes a notice to itself, so the page's own Escape shortcuts do not fire too", () => {
      const center = new NoticeCenter();
      const pageShortcut = vi.fn();
      document.addEventListener("keydown", pageShortcut);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));

      const isLeftToTheBrowser = fireEvent.keyDown(screen.getByRole("listitem"), { key: "Escape" });
      document.removeEventListener("keydown", pageShortcut);

      expect(screen.queryByRole("listitem")).toBeNull();
      expect(pageShortcut).not.toHaveBeenCalled();
      expect(isLeftToTheBrowser).toBe(false);
    });

    it("lets every other key in a notice through to the page", () => {
      const center = new NoticeCenter();
      const pageShortcut = vi.fn();
      document.addEventListener("keydown", pageShortcut);
      render(<NoticeRegion center={center} />);
      act(() => void center.notify({ tone: "error", title: "Export failed" }));

      fireEvent.keyDown(screen.getByRole("listitem"), { key: "k" });
      document.removeEventListener("keydown", pageShortcut);

      expect(pageShortcut).toHaveBeenCalledTimes(1);
    });
  });
});

describe("the button that closes a notice", () => {
  it("is the quiet button, not an outline removed by hand", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} />);

    act(() => void center.notify({ tone: "info", title: "Saved" }));

    expect(screen.getByRole("button", { name: DEFAULT_NOTICE_LABELS.close }).dataset.variant).toBe("quiet");
  });
});
