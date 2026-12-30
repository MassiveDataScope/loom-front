import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Playground } from "../support/playground";

test("applies an explicit theme before any application code runs", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loom.theme", "dark"));
  // With the app bundle blocked, only the inline bootstrap script can have set the attribute.
  await page.route("**/main.tsx*", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#root")).toBeEmpty();
});

test("follows the system preference when there is no explicit choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await Playground.open(page);
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe("rgb(16, 16, 16)");
});

for (const { theme, isDetailOpen } of [
  { theme: "light", isDetailOpen: false },
  { theme: "dark", isDetailOpen: false },
  { theme: "light", isDetailOpen: true },
  { theme: "dark", isDetailOpen: true },
]) {
  const shown = isDetailOpen ? "grid and a cell's detail" : "grid";
  test(`has no WCAG A/AA violations in the ${theme} theme, ${shown} included`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    await Playground.open(page);
    await page.getByRole("button", { name: "Partial" }).click();
    await expect(page.getByRole("grid")).toHaveAttribute("aria-rowcount", "100001");
    await page.getByRole("gridcell").first().focus();
    if (isDetailOpen) {
      await page.getByRole("gridcell").first().dblclick();
      await expect(page.getByRole("dialog")).toBeVisible();
    }

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(
      results.violations.map(
        (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}
