// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabPanel, Tabs } from "../../../src/ui";

afterEach(cleanup);

const TABS = [
  { id: "data", label: "Data" },
  { id: "history", label: "History" },
  { id: "details", label: "Details" },
];

function Example() {
  const [selected, setSelected] = useState("data");
  return (
    <>
      <Tabs idPrefix="sections" label="Table sections" tabs={TABS} selected={selected} onSelect={setSelected} />
      <TabPanel idPrefix="sections" tab={selected}>
        {selected} content
      </TabPanel>
    </>
  );
}

describe("Tabs", () => {
  it("exposes a named tablist whose selected tab owns the panel", () => {
    render(<Example />);
    const selected = screen.getByRole("tab", { name: "Data" });
    expect(screen.getByRole("tablist", { name: "Table sections" })).toBeTruthy();
    expect(selected.getAttribute("aria-selected")).toBe("true");
    const panel = screen.getByRole("tabpanel", { name: "Data" });
    expect(panel.id).toBe(selected.getAttribute("aria-controls"));
    expect(panel.textContent).toBe("data content");
  });

  it("keeps a single tab stop and moves with the arrow keys, Home and End", () => {
    render(<Example />);
    expect(screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0)).toHaveLength(1);

    const first = screen.getByRole("tab", { name: "Data" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "History" }).getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "History" }));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "End" });
    expect(screen.getByRole("tabpanel").textContent).toBe("details content");
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Data" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Details" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Home" });
    expect(screen.getByRole("tab", { name: "Data" }).getAttribute("aria-selected")).toBe("true");
  });

  it("moves the way the arrow points when the page reads right to left", () => {
    render(
      <div style={{ direction: "rtl" }}>
        <Example />
      </div>,
    );
    screen.getByRole("tab", { name: "Data" }).focus();

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "History" }));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Details" }));
  });

  it("can still be reached by keyboard when the selected tab is not in the list", () => {
    const onSelect = vi.fn();
    render(<Tabs idPrefix="gone" label="Sections" tabs={TABS} selected="removed" onSelect={onSelect} />);

    expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(screen.queryByRole("tab", { selected: true })).toBeNull();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Data" }), { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("details");
  });

  it("selects on click", () => {
    render(<Example />);
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.getByRole("tabpanel", { name: "History" })).toBeTruthy();
  });

  it("draws a tab's mark before its label, out of its accessible name", () => {
    render(
      <Tabs
        idPrefix="attempts"
        label="Attempts"
        tabs={[{ id: "a1", label: "Attempt 1 · Failed", mark: <b>×</b> }]}
        selected="a1"
        onSelect={() => undefined}
      />,
    );
    const tab = screen.getByRole("tab", { name: "Attempt 1 · Failed" });
    expect(tab.textContent).toBe("×Attempt 1 · Failed");
    expect(tab.querySelector("b")?.parentElement?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("two tab lists on one page (reuse review)", () => {
  it("keep their ids apart, so each panel is labelled by its own tab", () => {
    render(
      <>
        <Tabs
          idPrefix="left"
          label="Left"
          tabs={[{ id: "data", label: "Data" }]}
          selected="data"
          onSelect={() => undefined}
        />
        <TabPanel idPrefix="left" tab="data">
          left
        </TabPanel>
        <Tabs
          idPrefix="right"
          label="Right"
          tabs={[{ id: "data", label: "Data" }]}
          selected="data"
          onSelect={() => undefined}
        />
        <TabPanel idPrefix="right" tab="data">
          right
        </TabPanel>
      </>,
    );
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const panel of screen.getAllByRole("tabpanel")) {
      expect(document.getElementById(panel.getAttribute("aria-labelledby") ?? "")?.getAttribute("aria-controls")).toBe(
        panel.id,
      );
    }
  });
});
