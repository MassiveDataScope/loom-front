import { expect, test } from "@playwright/test";
import { ChartPanel } from "../support/chart-panel";
import { Playground } from "../support/playground";

test.skip(({ isMobile }) => !isMobile, "These check a phone's viewport and its touch screen.");

test("shows the point tapped and leaves the page free to scroll", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.plot.scrollIntoViewIfNeeded();

  await chart.plot.tap();

  await expect(chart.detail).toBeVisible();
  expect(await chart.plot.evaluate((plot) => getComputedStyle(plot).touchAction)).toBe("auto");
});

test("fits a phone's width with long names, a point shown and the table open", async ({ page }) => {
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.show("Long names");
  await chart.plot.tap();
  await expect(chart.detail).toBeVisible();
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  const inside = await chart.detail.evaluate((detail) => {
    const box = detail.getBoundingClientRect();
    const plot = detail.parentElement!.getBoundingClientRect();
    return box.left >= plot.left && box.right <= plot.right;
  });
  expect(inside).toBe(true);

  await page.getByRole("button", { name: "Show table" }).tap();
  await expect(page.getByRole("grid", { name: "Load over time" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

const KINDS = {
  Line: "Load over time",
  Area: "Load volume",
  Bar: "Load by slot",
  Histogram: "Spread of API load",
  Scatter: "API against worker load",
  Stacked: "Load piled by slot",
  Percent: "Load shares by slot",
  Horizontal: "Load by service",
  Range: "Load range over time",
  Heatmap: "Load by day and hour",
  Timeline: "Job runs",
};

test("never covers with the detail the element it describes", async ({ page }) => {
  await Playground.open(page);
  for (const [kind, name] of Object.entries(KINDS)) {
    await page.getByRole("group", { name: "Kind" }).getByRole("button", { name: kind, exact: true }).click();
    const plot = page.getByRole("application", { name });
    await plot.press("Home");
    for (let step = 0; step < 14; step += 1) {
      await expect(plot.locator('[data-marker="active"]')).toBeAttached();
      const covered = await plot.evaluate((element) => {
        const box = element.querySelector('[data-testid="chart-detail"]')!.getBoundingClientRect();
        const mark = element.querySelector('[data-marker="active"]')!.getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        const across = Math.min(box.right, mark.right) - Math.max(box.left, mark.left);
        const down = Math.min(box.bottom, mark.bottom) - Math.max(box.top, mark.top);
        const isOutside = box.left < bounds.left - 1 || box.right > bounds.right + 1;
        return (across > 0 && down > 0) || isOutside;
      });
      expect(covered, `${kind}, step ${step}`).toBe(false);
      await plot.press("ArrowRight");
    }
  }
});

test("keeps a heatmap and a timeline with long names inside 360 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await Playground.open(page);
  const chart = new ChartPanel(page);
  await chart.show("Long names");
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  for (const kind of ["Heatmap", "Timeline"] as const) {
    await page.getByRole("group", { name: "Kind" }).getByRole("button", { name: kind, exact: true }).click();
    const plot = page.getByRole("application", { name: KINDS[kind] });
    await plot.press("End");
    await expect(chart.detail).toBeVisible();
    expect(await overflow(), kind).toBeLessThanOrEqual(0);
  }
});
