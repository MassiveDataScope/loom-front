import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Playground } from "../support/playground";

const REGION = { name: "Notifications (F8)" } as const;
const EDGE_SPACE = 16;
const TOUCH_TARGET = 44;

test.skip(
  ({ isMobile }) => !isMobile,
  "These check a phone's viewport and its coarse pointer; the desktop project has neither.",
);

for (const theme of ["light", "dark"] as const) {
  test(`has no WCAG A/AA violations on a phone with a notice of each tone on show, in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    await Playground.open(page);
    for (const tone of ["info", "success", "warning", "error"])
      await page.getByRole("button", { name: `Notify ${tone}`, exact: true }).tap();
    const notices = page.getByRole("region", REGION).getByRole("listitem");
    await expect(notices).toHaveCount(4);
    // A notice fades in: measured halfway, its text has less contrast than it ends up with.
    await expect(notices.last()).toHaveCSS("opacity", "1");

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

test("draws every notice whole inside the screen, the usual space away from its edges", async ({ page }) => {
  // A notice slides in: measured halfway, it is not yet where it ends up.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await Playground.open(page);
  for (const tone of ["info", "success", "warning", "error"])
    await page.getByRole("button", { name: `Notify ${tone}`, exact: true }).tap();
  const notices = page.getByRole("region", REGION).getByRole("listitem");
  await expect(notices).toHaveCount(4);
  const screen = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
  }));

  const boxes = await notices.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().toJSON() as DOMRect),
  );

  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(EDGE_SPACE);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(Math.round(screen.width - box.right)).toBe(EDGE_SPACE);
  }
  expect(Math.round(screen.height - Math.max(...boxes.map((box) => box.bottom)))).toBe(EDGE_SPACE);
});

test("offers the close button and the action as touch targets of 44 px or more", async ({ page }) => {
  await Playground.open(page);
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  await page.getByRole("button", { name: "Notify with action" }).tap();
  const notice = page.getByRole("region", REGION).getByRole("listitem");

  const close = await notice.getByRole("button", { name: "Close" }).boundingBox();
  const action = await notice.getByRole("button", { name: "View report" }).boundingBox();

  // Rounded: WebKit reports a box a ten-thousandth of a pixel short of its CSS size.
  expect(Math.round(close?.width ?? 0)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  expect(Math.round(close?.height ?? 0)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  expect(Math.round(action?.height ?? 0)).toBeGreaterThanOrEqual(TOUCH_TARGET);
});

test("offers an action as a touch target of 44 px each way even when its label is one short word", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify with a short action" }).tap();

  const action = await page.getByRole("region", REGION).getByRole("button", { name: "OK" }).boundingBox();

  expect(Math.round(action?.width ?? 0)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  expect(Math.round(action?.height ?? 0)).toBeGreaterThanOrEqual(TOUCH_TARGET);
});

test("closes a notice with a tap on its close button, and acts on one with a tap on its action", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify error", exact: true }).tap();
  await page.getByRole("button", { name: "Notify with action" }).tap();
  const notices = page.getByRole("region", REGION).getByRole("listitem");
  await expect(notices).toHaveCount(2);

  await notices.first().getByRole("button", { name: "Close" }).tap();
  await expect(notices).toHaveCount(1);
  await notices.getByRole("button", { name: "View report" }).tap();

  await expect(notices).toHaveCount(0);
  await expect(page.getByText("Report opened")).toBeVisible();
});

test("moves the focus to the next notice, never to the page's start, when a close button is tapped", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "Safari does not give a button the focus when it is tapped, so there is no focus in the notice to move.",
  );
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify error", exact: true }).tap();
  await page.getByRole("button", { name: "Notify warning", exact: true }).tap();
  const notices = page.getByRole("region", REGION).getByRole("listitem");

  await notices.first().getByRole("button", { name: "Close" }).tap();

  await expect(notices).toHaveCount(1);
  await expect(notices).toBeFocused();
});
