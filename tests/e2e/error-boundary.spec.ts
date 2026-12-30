import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Playground } from "../support/playground";

for (const colorScheme of ["light", "dark"] as const) {
  test(`says a part failed, passes axe in ${colorScheme} and recovers by keyboard`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await Playground.open(page);
    await page.getByRole("button", { name: "Break this panel" }).click();
    const failed = page.getByRole("alert").filter({ hasText: "Something went wrong" });
    await expect(failed).toContainText("b07c41-trace");
    await expect(failed).not.toContainText("Not shown");

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map(({ id }) => id)).toEqual([]);

    await failed.getByRole("button", { name: "Try again" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Break this panel" })).toBeVisible();
  });
}
