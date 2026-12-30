import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Playground } from "../support/playground";

const TOUCH_TARGET = 44;

test.skip(({ isMobile }) => !isMobile, "These check a phone's viewport and its coarse pointer.");

for (const role of ["button", "tab"] as const) {
  test(`offers every ${role} as a touch target of 44 px or more each way`, async ({ page }) => {
    await Playground.open(page);
    const controls = page.getByRole(role);
    await expect(controls.first()).toBeVisible();
    const small = await controls.evaluateAll(
      (nodes, least) =>
        nodes
          .map((node) => ({ name: node.textContent, box: node.getBoundingClientRect() }))
          // Rounded: WebKit reports a box a ten-thousandth of a pixel short of its CSS size.
          .filter(({ box }) => Math.round(box.width) < least || Math.round(box.height) < least)
          .map(({ name, box }) => `${name}: ${box.width} x ${box.height}`),
      TOUCH_TARGET,
    );
    expect(small).toEqual([]);
  });
}

test("fits a phone's width: only the grid scrolls sideways", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Partial" }).tap();
  await expect(page.getByRole("grid")).toHaveAttribute("aria-rowcount", "100001");
  const { content, screen } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    screen: document.documentElement.clientWidth,
  }));
  expect(content).toBeLessThanOrEqual(screen);
});

test("cuts no button off at the side of its panel, with the live table open", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Connect", exact: true }).tap();
  await expect(page.getByRole("grid", { name: "Live readings" })).toBeVisible();
  const cut = await page.getByRole("button").evaluateAll((buttons) =>
    buttons
      .filter((button) => {
        const panel = button.closest("section");
        return panel !== null && button.getBoundingClientRect().right > panel.getBoundingClientRect().right;
      })
      .map((button) => button.textContent),
  );
  expect(cut).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`has no WCAG A/AA violations on a phone in the ${theme} theme, grid included`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    await Playground.open(page);
    await page.getByRole("button", { name: "Partial" }).tap();
    await expect(page.getByRole("grid")).toHaveAttribute("aria-rowcount", "100001");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map(
        (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

test("wraps a long word in a title, a state or an error instead of widening the page", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Run query" }).waitFor();
  const overflowing = await page.evaluate(() => {
    const word = "x".repeat(120);
    const status = document.querySelector('[role="status"][aria-label="Failed status"] span span:last-child');
    const texts = [...document.querySelectorAll('h2, [role="alert"] p, [role="alert"] code'), status];
    const found = texts.filter((node) => node !== null && node.childElementCount === 0) as Element[];
    for (const node of found) node.textContent = word;
    return found
      .filter((node) => node.getBoundingClientRect().right > document.documentElement.clientWidth)
      .map((node) => node.className || node.tagName);
  });
  expect(overflowing).toEqual([]);
});
