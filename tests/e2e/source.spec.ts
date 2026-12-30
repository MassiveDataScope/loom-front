import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Playground } from "../support/playground";

test("shows the same rows alike from JSON and from Arrow, and passes axe with both (SC-002)", async ({ page }) => {
  // Axe reads colours as they are at that instant: a button half way through its transition reads as low contrast.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await Playground.open(page);
  const grid = page.getByRole("grid", { name: "Sample rows" });
  const readings: string[] = [];
  for (const format of ["JSON", "Arrow"]) {
    await page.getByRole("button", { name: format, exact: true }).click();
    await expect(grid).toHaveAttribute("aria-rowcount", "4");
    readings.push(await grid.innerText());
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  expect(readings[0]).toContain("9007199254740993");
  expect(readings[1]).toBe(readings[0]);
});

test("keeps the good rows and names the bad one, without its value", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "JSON with a bad row" }).click();
  await expect(page.getByRole("grid", { name: "Sample rows" })).toHaveAttribute("aria-rowcount", "4");
  const notice = page.getByRole("status").filter({ hasText: "rows[3].order_id" });
  await expect(notice).toBeVisible();
  await expect(notice).not.toContainText("not a number");
});
