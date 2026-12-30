import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ChartPanel } from "../support/chart-panel";
import { StrictSite } from "../support/strict-site";
import { tabKeys } from "../support/keyboard";
import { Playground } from "../support/playground";

/** The first series colour in the light theme. */
const BLUE = "37,125,224";
const RED = "255,0,0";

test("is explored and selected with the keyboard alone", async ({ page, browserName }) => {
  const tab = tabKeys(browserName);
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.show("Three series");

  await page.getByRole("group", { name: "Sample" }).getByRole("button", { name: "Long names" }).focus();
  await page.keyboard.press(tab.forward);
  await expect(chart.plot).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(chart.announcement).toContainText("Worker");
  await expect(chart.detail).toContainText("2026-12-01T01:00:00");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Picked: worker, row 1")).toBeVisible();
  await expect(chart.plot.locator('[data-marker="selected"]')).toBeVisible();

  await page.keyboard.press("End");
  await expect(chart.detail).toContainText("2026-12-03T23:00:00");
  await page.keyboard.press("Escape");
  await expect(chart.detail).toHaveCount(0);

  await page.keyboard.press(tab.forward);
  await expect(page.getByRole("button", { name: "Show table" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("grid", { name: "Load over time" })).toHaveAttribute("aria-rowcount", "73");
});

test("draws no grid until the table is asked for", async ({ page }) => {
  await Playground.open(page);
  await expect(new ChartPanel(page).plot).toBeVisible();
  await expect(page.getByRole("grid")).toHaveCount(0);
});

test("shows the point under the pointer and picks it", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.plot.scrollIntoViewIfNeeded();
  const box = (await chart.plot.boundingBox())!;

  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await expect(chart.detail).toContainText("2026-12-03T23:00:00");
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByText("Picked: api, row 71")).toBeVisible();
});

test("follows the tokens, however a product switches them", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.show("Three series");
  await expect.poll(async () => (await chart.colours())[BLUE] ?? 0).toBeGreaterThan(0);

  await page.addStyleTag({ content: ':root[data-look="other"] { --nt-color-series-1: #ff0000; }' });
  await page.evaluate(() => document.documentElement.setAttribute("data-look", "other"));

  await expect.poll(async () => (await chart.colours())[RED] ?? 0).toBeGreaterThan(0);
  expect((await chart.colours())[BLUE]).toBeUndefined();
});

test("tells the series apart by their patterns in forced colours", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.show("Three series");
  await expect.poll(async () => (await chart.colours())[BLUE] ?? 0).toBeGreaterThan(0);
  const themed = Object.keys(await chart.colours());

  await page.emulateMedia({ forcedColors: "active" });

  // The system's own tones stay, such as that of the grid: none of the theme's does.
  await expect
    .poll(async () => {
      const left = await chart.colours();
      return themed.filter((colour) => colour in left);
    })
    .toEqual([]);
  const patterns = await page
    .getByRole("list", { name: "Legend" })
    .locator("line")
    .evaluateAll((lines) => lines.map((line) => line.getAttribute("stroke-dasharray") ?? "solid"));
  expect(new Set(patterns).size).toBe(3);
});

for (const theme of ["light", "dark"] as const) {
  test(`passes axe with a point shown and the table open, in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    // A button half way through its colour transition reads as low contrast.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await Playground.open(page);
    const chart = new ChartPanel(page);
    for (const sample of ["Failed", "Empty", "Reference line"]) {
      await chart.show(sample);
      expect((await new AxeBuilder({ page }).analyze()).violations, sample).toEqual([]);
    }
    await page.getByRole("button", { name: "Show table" }).click();
    await expect(page.getByRole("grid", { name: "Load over time" })).toBeVisible();
    await chart.plot.press("ArrowRight");
    await expect(chart.detail).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test("lays bars across, piled and as a band, each explored and picked by keyboard", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  const kinds = page.getByRole("group", { name: "Kind" });
  for (const [kind, name, picked] of [
    ["Stacked", "Load piled by slot", "Picked: api, row 1"],
    ["Percent", "Load shares by slot", "Picked: api, row 1"],
    ["Horizontal", "Load by service", "Picked: api, row 1"],
    ["Range", "Load range over time", "Picked: api, row 1"],
  ] as const) {
    await kinds.getByRole("button", { name: kind, exact: true }).click();
    const plot = page.getByRole("application", { name });
    await plot.press("ArrowRight");
    await plot.press("ArrowRight");
    await plot.press("Enter");
    await expect(page.getByText(picked), kind).toBeVisible();
    await expect(chart.detail, kind).toBeVisible();
    await expect(plot.locator('[data-marker="selected"]'), kind).toBeAttached();
  }
});

test("shows a figure that follows its live source, with no tab stop of its own", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await page.getByRole("group", { name: "Kind" }).getByRole("button", { name: "Figure", exact: true }).click();
  await chart.show("Live");
  const figure = page.getByRole("figure", { name: "API load now" });
  const first = await figure.textContent();

  await expect.poll(() => figure.textContent()).not.toBe(first);
  await expect(figure.locator("[tabindex]")).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`gives the rings a ground of their own, the focused one on top, in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    await Playground.open(page);
    await page.getByRole("group", { name: "Kind" }).getByRole("button", { name: "Stacked", exact: true }).click();
    const plot = page.getByRole("application", { name: "Load piled by slot" });
    await plot.press("Home");
    await plot.press("Enter");

    const marks = await plot.locator('[data-marker="active"], [data-marker="selected"]').evaluateAll((elements) =>
      elements.map((element) => {
        const probe = document.body.appendChild(document.createElement("div"));
        probe.className = "probe";
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(".probe { background: var(--nt-color-bg) }");
        document.adoptedStyleSheets = [sheet];
        const ground = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const { boxShadow } = getComputedStyle(element);
        return { kind: element.getAttribute("data-marker"), hasGround: boxShadow.startsWith(ground) };
      }),
    );

    // Painted in this order, so that the ground of the chosen one does not hide the ring of the focused one.
    expect(marks).toEqual([
      { kind: "selected", hasGround: true },
      { kind: "active", hasGround: true },
    ]);
  });
}

test("walks a heatmap with the four arrows and keeps its steps apart in forced colours", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page, "Load by day and hour");
  await page.getByRole("group", { name: "Kind" }).getByRole("button", { name: "Heatmap", exact: true }).click();
  const { plot } = chart;

  await plot.press("ArrowRight");
  await plot.press("ArrowDown");
  await plot.press("ArrowRight");
  await expect(chart.announcement).toContainText("hour 01h. day Tue");
  await plot.press("ArrowUp");
  await plot.press("ArrowLeft");
  await plot.press("Enter");
  await expect(page.getByText("Picked: load, row 0")).toBeVisible();
  await expect(page.getByRole("list", { name: "Scale" }).getByRole("listitem")).toHaveCount(6);

  await expect.poll(async () => Object.keys(await chart.colours()).length).toBeGreaterThan(0);
  await page.emulateMedia({ forcedColors: "active" });
  await expect.poll(async () => Object.keys(await chart.colours())).toEqual([]);
});

test("walks a state timeline along and across its lanes, its states told apart in forced colours", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page, "Job runs");
  await page.getByRole("group", { name: "Kind" }).getByRole("button", { name: "Timeline", exact: true }).click();

  await chart.plot.press("ArrowRight");
  await expect(chart.announcement).toContainText("job extract");
  await chart.plot.press("ArrowDown");
  await expect(chart.announcement).toContainText("job transform");
  await chart.plot.press("End");
  await expect(chart.detail).toContainText("Still running");
  await chart.plot.press("Enter");
  await expect(page.getByText(/Picked: status, row \d+/)).toBeVisible();

  await expect.poll(async () => Object.keys(await chart.colours()).length).toBeGreaterThan(0);
  await page.emulateMedia({ forcedColors: "active" });
  await expect.poll(async () => Object.keys(await chart.colours())).toEqual([]);
});

test.describe("built, under a strict content security policy", () => {
  let site: StrictSite;
  test.beforeAll(async () => {
    site = await StrictSite.start("tests/e2e/strict-chart");
  });
  test.afterAll(async () => {
    await site.stop();
  });

  for (const kind of [
    "line",
    "area",
    "bar",
    "histogram",
    "scatter",
    "stacked",
    "percent",
    "horizontal",
    "range",
    "heatmap",
    "timeline",
  ]) {
    test(`draws, reads and opens the table of a ${kind} chart with no CSP violation, passing axe`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        const violations: string[] = [];
        Object.assign(window, { violations });
        document.addEventListener("securitypolicyviolation", (event) => violations.push(event.effectiveDirective));
      });
      const violations = () => page.evaluate(() => (window as unknown as { violations: string[] }).violations);
      // A button half way through its colour transition reads as low contrast.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${site.url}#${kind}`);

      const plot = page.getByRole("application", { name: "Readings" });
      await plot.press("ArrowRight");
      await plot.press("Enter");
      await expect(page.getByTestId("chart-detail")).toBeVisible();
      await page.getByRole("button", { name: "Show table" }).click();
      await expect(page.getByRole("grid", { name: "Readings" })).toBeVisible();
      await expect(page.locator("img")).toHaveCount(0);
      expect(await violations()).toEqual([]);
      // Axe writes styles of its own, which the policy rightly refuses: violations were read before it.
      for (const theme of ["light", "dark"]) {
        await page.evaluate((name) => (document.documentElement.dataset.theme = name), theme);
        expect((await new AxeBuilder({ page }).analyze()).violations, theme).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }

  for (const [kind, shown] of [
    ["figure", "figure"],
    ["refused", "status"],
  ] as const) {
    test(`shows ${kind} as text with no CSP violation, passing axe`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        const violations: string[] = [];
        Object.assign(window, { violations });
        document.addEventListener("securitypolicyviolation", (event) => violations.push(event.effectiveDirective));
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${site.url}#${kind}`);

      await expect(page.getByRole(shown)).toContainText(shown === "figure" ? "<img src=x" : "Row 0");
      await expect(page.locator("img")).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((name) => (document.documentElement.dataset.theme = name), theme);
        expect((await new AxeBuilder({ page }).analyze()).violations, theme).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }

  test("lines up the names and the values of figures of different heights in a row", async ({ page }) => {
    const lab = await StrictSite.start("tests/e2e/chart-lab");
    await page.goto(`${lab.url}#more-figure`);
    await expect(page.getByRole("figure")).toHaveCount(4);
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("main { display: grid; grid-template-columns: repeat(4, 1fr) }");
      document.adoptedStyleSheets = [sheet];
    });

    const tops = await page.getByRole("figure").evaluateAll((figures) =>
      figures.map((figure) => {
        const [name, value] = [figure.querySelector("figcaption")!, figure.querySelector("p")!];
        return `${name.getBoundingClientRect().top} ${value.getBoundingClientRect().top}`;
      }),
    );
    await lab.stop();

    expect(new Set(tops).size).toBe(1);
  });

  test("draws, reads and opens its table with no CSP or Trusted Types violation", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const violations: string[] = [];
      Object.assign(window, { violations });
      document.addEventListener("securitypolicyviolation", (event) => violations.push(event.effectiveDirective));
    });
    const violations = () => page.evaluate(() => (window as unknown as { violations: string[] }).violations);
    await page.goto(site.url);

    const plot = page.getByRole("application", { name: "Readings" });
    await plot.press("ArrowRight");
    await plot.hover();
    await expect(page.getByTestId("chart-detail")).toContainText("<img src=x onerror=alert(1)>");
    await plot.click();
    await page.getByRole("button", { name: "Show table" }).click();
    await expect(page.getByRole("grid", { name: "Readings" })).toBeVisible();
    await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
    await page.emulateMedia({ forcedColors: "active" });
    await page.setViewportSize({ width: 500, height: 800 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    expect(errors).toEqual([]);
    expect(await violations()).toEqual([]);
    // The policy is in force and is watched: a style written as an attribute is refused and reported.
    await page.evaluate(() => document.body.setAttribute("style", "color: red"));
    await expect.poll(violations).toContain("style-src-attr");
  });
});
