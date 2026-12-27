import { expect, test } from "@playwright/test";
import { ChartPanel } from "../support/chart-panel";

test.skip(({ isMobile }) => !isMobile, "These check a phone's viewport and its touch screen.");

test("shows the point tapped and leaves the page free to scroll", async ({ page }) => {
  await page.goto("/");
  const chart = new ChartPanel(page);
  await chart.plot.scrollIntoViewIfNeeded();

  await chart.plot.tap();

  await expect(chart.detail).toBeVisible();
  expect(await chart.plot.evaluate((plot) => getComputedStyle(plot).touchAction)).toBe("auto");
});

test("fits a phone's width with long names, a point shown and the table open", async ({ page }) => {
  await page.goto("/");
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
