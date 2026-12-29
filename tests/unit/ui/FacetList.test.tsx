import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FacetList } from "../../../src/ui";

afterEach(cleanup);

const OPTIONS = [
  { key: "red", label: "Red", count: 3 },
  { key: "blue", label: "Blue", count: 0 },
  { key: "grey", label: "Grey" },
];
const hrefOf = (key: string | null) => `#colour-${key}`;

describe("a facet list of links", () => {
  it("is a named navigation whose links say their counts and which one is current", () => {
    render(
      <FacetList label="Colour" options={OPTIONS} all={{ label: "All", count: 8 }} selected="red" hrefOf={hrefOf} />,
    );
    expect(screen.getByRole("navigation", { name: "Colour" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "All 8" }).getAttribute("href")).toBe("#colour-null");
    expect(screen.getByRole("link", { name: "Red 3" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("link", { name: "Grey" }).getAttribute("href")).toBe("#colour-grey");
    expect(screen.getByRole("link", { name: "Grey" }).hasAttribute("aria-current")).toBe(false);
  });

  it("disables an option with nothing behind it", () => {
    render(<FacetList label="Colour" options={OPTIONS} selected={null} hrefOf={hrefOf} />);
    const empty = screen.getByRole("link", { name: "Blue 0" });
    expect(empty.getAttribute("aria-disabled")).toBe("true");
    expect(empty.hasAttribute("href")).toBe(false);
    expect(screen.queryByRole("link", { name: /All/ })).toBeNull();
  });

  it("keeps the selected option reachable when it has nothing", () => {
    render(<FacetList label="Colour" options={OPTIONS} selected="blue" hrefOf={hrefOf} />);
    const current = screen.getByRole("link", { name: "Blue 0" });
    expect(current.getAttribute("href")).toBe("#colour-blue");
    expect(current.hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("a facet list of buttons", () => {
  it("is a named group of pressed or not pressed buttons", () => {
    render(
      <FacetList label="Colour" options={OPTIONS} all={{ label: "All" }} selected={null} onChoose={() => undefined} />,
    );
    expect(screen.getByRole("group", { name: "Colour" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Red 3" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("picks an option, and never a disabled one", () => {
    const onPick = vi.fn();
    render(
      <FacetList label="Colour" options={OPTIONS} all={{ label: "All", count: 0 }} selected="red" onChoose={onPick} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue 0" }));
    fireEvent.click(screen.getByRole("button", { name: "All 0" }));
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Grey" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith("grey");
  });

  it("picks all as no key", () => {
    const onPick = vi.fn();
    render(<FacetList label="Colour" options={OPTIONS} all={{ label: "All" }} selected="red" onChoose={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(null);
  });
});
