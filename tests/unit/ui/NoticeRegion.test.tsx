// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoticeCenter } from "../../../src/core";
import { DEFAULT_NOTICE_LABELS, NoticeRegion } from "../../../src/ui";

afterEach(cleanup);

describe("NoticeRegion", () => {
  it("is a named landmark whose two live regions exist, empty, before any notice", () => {
    render(<NoticeRegion center={new NoticeCenter()} />);

    const region = screen.getByRole("region", { name: "Notifications" });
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

    act(() => void center.notify({ tone: "error", title: "Export failed", action: { label: "Retry", onSelect: vi.fn() } }));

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
    act(() => void center.notify({ tone: "success", title: "Export ready", action: { label: "Open", onSelect: vi.fn() } }));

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

    expect(screen.getByRole("region", { name: "Avisos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeTruthy();
    expect(within(screen.getByRole("listitem")).getByText("Hecho")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Hecho: Listo");
  });

  it("keeps the default of a label the consumer leaves out", () => {
    const center = new NoticeCenter();
    render(<NoticeRegion center={center} labels={{ close: "Cerrar" }} />);

    act(() => void center.notify({ tone: "info", title: "Listo" }));

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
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
    expect(within(second).getByRole("region", { name: "Notifications" })).toBeTruthy();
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
});
