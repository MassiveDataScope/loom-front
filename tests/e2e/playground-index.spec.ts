import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Playground } from "../support/playground";

const SECTIONS = [
  ["grid", "Results grid"],
  ["sources", "Same rows, two formats"],
  ["csv", "CSV download and roles"],
  ["live", "Live data"],
  ["queries", "Queries"],
  ["listing", "Listing screen"],
  ["forms", "Forms"],
  ["charts", "Charts"],
  ["notices", "Notices"],
  ["server-notices", "Notices from the server"],
  ["session", "Session"],
  ["tabs", "Tabs"],
  ["buttons", "Buttons"],
  ["popovers", "Menus, panels, tips and copying"],
  ["status", "Status and progress"],
  ["errors", "Errors"],
  ["empty-state", "Empty state"],
] as const;

test("the index leads to every section, in order", async ({ page }) => {
  await Playground.open(page);
  const links = page.getByRole("navigation", { name: "Contents" }).getByRole("link");
  await expect(links).toHaveCount(SECTIONS.length);

  for (const [position, [id, title]] of SECTIONS.entries()) {
    await links.nth(position).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    const section = page.locator(`[id="${id}"]`);
    // The listing is closed until asked for, so what it shows is its button.
    const name = id === "listing" ? "button" : "heading";
    await expect(section.getByRole(name, { name: title, exact: true })).toBeInViewport();
  }
});

test("an address with a section's anchor opens at it", async ({ page }) => {
  await page.goto("/#popovers");

  await expect(page.getByRole("heading", { name: "Menus, panels, tips and copying" })).toBeInViewport();
});

test("the index has no WCAG A/AA violations", async ({ page }) => {
  await Playground.open(page);
  await expect(page.getByRole("navigation", { name: "Contents" })).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();

  expect(results.violations.map((violation) => violation.id)).toEqual([]);
});
