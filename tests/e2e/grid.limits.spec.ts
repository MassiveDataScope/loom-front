import { expect, test } from "@playwright/test";
import { StrictSite } from "../support/strict-site";

/** A wait a person does not notice as one. */
const LONGEST_STEP_MS = 100;
/** CI paints WebKit without a graphics card, and takes nearly the whole of the other limit. */
const LONGEST_WEBKIT_STEP_MS = 250;

let site: StrictSite;
test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/grid-lab");
});
test.afterAll(async () => {
  await site.stop();
});

test("scrolls 20,000 rows of 60 columns without stalling", { tag: "@timed" }, async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(site.url);
  const grid = page.getByRole("grid");
  await expect(grid.getByRole("gridcell").first()).toBeVisible();

  // Each step is timed from the scroll to the frame that shows its cells.
  const medians = await grid.evaluate(async (element) => {
    const medianOf = async (scroll: (step: number) => void) => {
      const times: number[] = [];
      for (let step = 1; step <= 40; step += 1) {
        const start = performance.now();
        scroll(step);
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
        times.push(performance.now() - start);
      }
      return times.sort((one, other) => one - other)[20]!;
    };
    return {
      across: await medianOf((step) => (element.scrollLeft = step * 100)),
      down: await medianOf((step) => (element.scrollTop = step * 120)),
      far: await medianOf((step) => (element.scrollTop = step * 12_000)),
    };
  });

  const shown = Object.entries(medians).map(([way, time]) => `${way} ${time.toFixed(0)} ms`);
  console.log(`A step of the grid takes: ${shown.join(", ")} (${browserName})`);
  // The cells it ended on, past the first column, which is always in view.
  await expect(grid.locator('[role="gridcell"][data-row="17155"][data-column="30"]')).toBeInViewport();
  expect(Math.max(...Object.values(medians))).toBeLessThanOrEqual(
    browserName === "webkit" ? LONGEST_WEBKIT_STEP_MS : LONGEST_STEP_MS,
  );
});
