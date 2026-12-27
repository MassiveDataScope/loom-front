import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Figure } from "../../../src/charts";

const mounted = vi.hoisted(() => ({ plots: 0 }));

/** A figure draws no canvas: any that were made would be counted here. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    constructor() {
      mounted.plots += 1;
    }
  },
}));

const figure = () => screen.getByRole("figure", { name: "Queries today" });
const trend = () => figure().querySelector("svg[data-trend]");
const lines = () => trend()?.querySelector("path")?.getAttribute("d") ?? "";

afterEach(cleanup);

describe("Figure", () => {
  it("reads its name, its value, the change and what it is compared with, in that order", () => {
    render(<Figure label="Queries today" value="128.4k" change="+12%" comparedTo="against yesterday" />);

    expect(figure().textContent).toBe("Queries today128.4k+12% against yesterday");
  });

  it("needs only a name and a value", () => {
    render(<Figure label="Queries today" value="128.4k" />);

    expect(figure().textContent).toBe("Queries today128.4k");
    expect(trend()).toBeNull();
  });

  it("shows every digit of its value as given", () => {
    render(<Figure label="Queries today" value="12,345,678,901,234,567,890.123456789" />);

    expect(figure().textContent).toContain("12,345,678,901,234,567,890.123456789");
  });

  it.each([
    ["good", "Better"],
    ["bad", "Worse"],
  ] as const)("says a %s change in words beside an icon, not by colour alone", (tone, word) => {
    render(<Figure label="Queries today" value="1" change="+2" tone={tone} />);

    expect(figure().textContent).toContain(`${word}: +2`);
    expect(figure().querySelector(`[data-tone="${tone}"] svg`)?.getAttribute("aria-hidden")).toBe("true");
  });

  it("judges nothing unless the product does", () => {
    render(<Figure label="Queries today" value="1" change="-40%" />);

    expect(figure().querySelector("[data-tone]")).toBeNull();
    expect(figure().textContent).not.toMatch(/Better|Worse/);
  });

  it("takes its own words from the product", () => {
    render(<Figure label="Queries today" value="1" change="+2" tone="good" labels={{ better: "Mejor" }} />);

    expect(figure().textContent).toContain("Mejor: +2");
  });

  it("hides its trend from assistive technology and gives it no tab stop, drawing no canvas", () => {
    render(<Figure label="Queries today" value="1" trend={[1, 3, 2]} />);

    expect(trend()!.getAttribute("aria-hidden")).toBe("true");
    expect(trend()!.getAttribute("focusable")).toBe("false");
    expect(figure().querySelector("[tabindex]")).toBeNull();
    expect(mounted.plots).toBe(0);
  });

  it("draws the trend from its lowest to its highest value, breaking it at a null", () => {
    render(<Figure label="Queries today" value="1" trend={[0, 10, null, 5, 5]} />);

    expect(lines()).toBe("M0 30L25 2M75 16L100 16");
  });

  it.each([
    ["a flat trend", [7, 7], "M0 16L100 16"],
    ["a lone value", [7], "M50 16L50 16"],
    ["a value between nulls", [null, 7, null], "M50 16L50 16"],
    ["values too far apart to subtract", [-1.5e308, 1.5e308], "M0 30L100 2"],
  ])("draws %s", (_case, values, path) => {
    render(<Figure label="Queries today" value="1" trend={values} />);

    expect(lines()).toBe(path);
  });

  it.each([[[]], [[null, Number.NaN, Number.POSITIVE_INFINITY]]])("draws no trend for %j", (values) => {
    render(<Figure label="Queries today" value="1" trend={values} />);

    expect(trend()).toBeNull();
  });
});
