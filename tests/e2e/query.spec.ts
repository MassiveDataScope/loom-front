import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { StrictSite } from "../support/strict-site";
import { Playground } from "../support/playground";

const ANIMATION_MS = 3000;

test.describe("a screen change with a long view transition", () => {
  let site: StrictSite;

  test.beforeAll(async () => {
    site = await StrictSite.start("tests/e2e/query-lab");
  });

  test.afterAll(async () => {
    await site.stop();
  });

  test("asks for what the next screen reads long before the animation ends", async ({ page }) => {
    await page.goto(site.url);
    const open = page.getByRole("button", { name: "Open" });
    await expect(open).toBeVisible();

    const { askedAfterMs, endedAfterMs, requests } = await open.evaluate(async (button) => {
      const isAnimating = () =>
        document.getAnimations().some(({ effect }) => {
          const pseudo = (effect as KeyframeEffect | null)?.pseudoElement;
          return pseudo?.startsWith("::view-transition") ?? false;
        });
      const nextFrame = () => new Promise(requestAnimationFrame);
      const clickedAt = performance.now();
      (button as HTMLButtonElement).click();
      while (!isAnimating()) await nextFrame();
      while (isAnimating()) await nextFrame();
      const marks = performance.getEntriesByName("query-lab:request");
      return {
        askedAfterMs: (marks[0]?.startTime ?? Infinity) - clickedAt,
        endedAfterMs: performance.now() - clickedAt,
        requests: marks.length,
      };
    });

    expect(endedAfterMs).toBeGreaterThan(ANIMATION_MS);
    expect(askedAfterMs).toBeLessThan(ANIMATION_MS / 6);
    expect(requests).toBe(1);
    await expect(page.getByText("the detail")).toBeVisible();
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme}, and a command refreshes what it changed`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await Playground.open(page);
    await page.getByRole("button", { name: "Open Beta" }).click();
    await page.getByRole("button", { name: "Add a visit" }).click();
    await expect(page.getByText("Beta: 1 visits")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map(({ id }) => id)).toEqual([]);
  });
}
