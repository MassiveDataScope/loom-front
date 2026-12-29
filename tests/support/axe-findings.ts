import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/** What axe finds against WCAG 2.1 A and AA, a line each, so that a failure says which and where. */
export class AxeFindings {
  static async on(page: Page): Promise<string[]> {
    await AxeFindings.stillness(page);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return results.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(" | ")}`);
  }

  /**
   * Waits for what is changing colour, whose contrast axe would measure halfway. What never ends, or is paused, is not
   * waited for.
   */
  private static async stillness(page: Page): Promise<void> {
    await page.evaluate(async () => {
      const ending = document
        .getAnimations()
        .filter((each) => each.playState === "running" && each.effect?.getComputedTiming().endTime !== Infinity);
      await Promise.allSettled(ending.map((each) => each.finished));
    });
  }
}
