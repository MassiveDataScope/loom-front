import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { tabKeys } from "../support/keyboard";
import { Playground } from "../support/playground";

const REGION = { name: "Notifications (F8)" } as const;

for (const theme of ["light", "dark"] as const) {
  test(`has no WCAG A/AA violations with a notice of each tone on show, in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    await Playground.open(page);
    for (const tone of ["info", "success", "warning", "error"])
      await page.getByRole("button", { name: `Notify ${tone}`, exact: true }).click();
    const notices = page.getByRole("region", REGION).getByRole("listitem");
    await expect(notices).toHaveCount(4);
    await page.keyboard.press("F8");
    await expect(notices.last()).toBeFocused();
    await expect(notices.last()).toHaveCSS("opacity", "1");

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(
      results.violations.map(
        (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

test("keeps the close button at its desktop size where the pointer is fine", async ({ page, isMobile }) => {
  test.skip(isMobile, "A phone has a coarse pointer; its touch target is checked in notices.mobile.spec.ts.");
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify error", exact: true }).click();

  const notice = page.getByRole("region", REGION).getByRole("listitem");
  await expect(notice).toHaveCSS("opacity", "1");
  const close = await notice.getByRole("button", { name: "Close" }).boundingBox();

  expect(close?.width).toBe(32);
  expect(close?.height).toBe(32);
});

test("reaches, acts on and closes notices with the keyboard alone, and the focus always lands somewhere", async ({
  page,
  isMobile,
  browserName,
}) => {
  test.skip(isMobile, "A phone has no keyboard to press F8, Tab or Escape on.");
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify error", exact: true }).press("Enter");
  const opener = page.getByRole("button", { name: "Notify with action" });
  await opener.press("Enter");
  const notices = page.getByRole("region", REGION).getByRole("listitem");
  await expect(notices).toHaveCount(2);

  await page.keyboard.press("F8");
  await expect(notices.last()).toBeFocused();
  await expect(notices.last()).toHaveCSS("outline-style", "solid");
  await expect(notices.last()).toHaveCSS("outline-width", "2px");
  await page.keyboard.press(tabKeys(browserName).forward);
  await expect(page.getByRole("button", { name: "View report" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("Report opened")).toBeVisible();
  await expect(notices).toHaveCount(1);
  await expect(notices.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(notices).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("takes the focus to the region, with a visible ring, when it came from nowhere and the last notice is closed", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A phone has no keyboard to press F8 or Escape on.");
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify error", exact: true }).click();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const region = page.getByRole("region", REGION);

  await page.keyboard.press("F8");
  await expect(region.getByRole("listitem")).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(region).toBeFocused();
  await expect(region).toHaveCSS("outline-style", "solid");
  const ring = await region.boundingBox();
  expect(ring?.width).toBeGreaterThan(100);
  expect(ring?.height).toBeGreaterThan(20);
});

test("moves the focus to the next notice, never to the page's start, when a close button is clicked", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "On a phone the close button is tapped, not clicked: notices.mobile.spec.ts checks it.");
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify error", exact: true }).click();
  await page.getByRole("button", { name: "Notify warning", exact: true }).click();
  const notices = page.getByRole("region", REGION).getByRole("listitem");

  await notices.first().getByRole("button", { name: "Close" }).click();

  await expect(notices).toHaveCount(1);
  await expect(notices.first()).toBeFocused();
  await notices.first().getByRole("button", { name: "Close" }).click();
  await expect(notices).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
});

test("holds back a notice raised under a real modal dialog, without letting its time run, and shows it when the dialog closes", async ({
  page,
}) => {
  await page.clock.install({ time: 0 });
  await Playground.open(page);
  await page.clock.pauseAt(10_000);
  const region = page.getByRole("region", REGION);
  await page.getByRole("button", { name: "Notify under a dialog" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.clock.runFor(500);
  await page.clock.runFor(60_000);
  expect(await page.evaluate(() => document.querySelector("dialog:modal") !== null)).toBe(true);
  await expect(region.getByRole("listitem")).toHaveCount(0);
  await expect(region.getByRole("status")).toBeEmpty();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await expect(region.getByRole("listitem")).toHaveText(/Finished under the dialog/);
  await expect(region.getByRole("status")).toHaveText("Success: Finished under the dialog");
  await page.clock.runFor(5800);
  await expect(region.getByRole("listitem")).toHaveCount(1);
  await page.clock.runFor(400);
  await expect(region.getByRole("listitem")).toHaveCount(0);
});

test("keeps the notices while the pointer is on any of them, and lets them go once it leaves", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A finger does not hover.");
  await page.clock.install({ time: 0 });
  await Playground.open(page);
  await page.clock.pauseAt(10_000);
  await page.getByRole("button", { name: "Notify info", exact: true }).click();
  await page.getByRole("button", { name: "Notify success", exact: true }).click();
  const notices = page.getByRole("region", REGION).getByRole("listitem");

  await notices.first().hover();
  await page.clock.runFor(60_000);
  await expect(notices).toHaveCount(2);
  await notices.last().hover();
  await page.clock.runFor(60_000);
  await expect(notices).toHaveCount(2);
  await page.mouse.move(10, 10);
  await page.clock.runFor(5800);
  await expect(notices).toHaveCount(2);
  await page.clock.runFor(400);

  await expect(notices).toHaveCount(0);
});

test("shows as many notices of a burst as the centre allows, and one notice for an id raised again", async ({
  page,
}) => {
  await Playground.open(page);
  const notices = page.getByRole("region", REGION).getByRole("listitem");

  await page.getByRole("button", { name: "Notify a burst" }).click();
  await expect(notices).toHaveCount(4);
  for (let closed = 0; closed < 20; closed += 1) await notices.first().getByRole("button", { name: "Close" }).click();
  await expect(notices).toHaveCount(0);
  await page.getByRole("button", { name: "Notify the same id" }).click();
  await page.getByRole("button", { name: "Notify the same id" }).click();

  await expect(notices).toHaveCount(1);
  await expect(notices).toHaveText(/Sync run 2/);
});

test("animates a notice's entry unless the person asks for less motion", async ({ page }) => {
  await Playground.open(page);

  await page.getByRole("button", { name: "Notify error", exact: true }).click();

  await expect(page.getByRole("region", REGION).getByRole("listitem")).toHaveCSS("animation-duration", "0.18s");
});

test("brings a notice in without animation or transition when the person asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await Playground.open(page);

  await page.getByRole("button", { name: "Notify error", exact: true }).click();

  const notice = page.getByRole("region", REGION).getByRole("listitem");
  await expect(notice).toHaveCSS("animation-duration", "0s");
  await expect(notice).toHaveCSS("transition-duration", "0s");
  await expect(notice).toHaveCSS("opacity", "1");
  await expect(notice).toHaveCSS("transform", "none");
  expect(
    await notice.evaluate(
      (element) => element.getAnimations().filter((animation) => animation.playState === "running").length,
    ),
  ).toBe(0);
});

test("leaves the focus where the person put it when they click away from a notice and it later expires", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A phone has no keyboard to press F8 on.");
  await page.clock.install({ time: 0 });
  await Playground.open(page);
  await page.clock.pauseAt(10_000);
  await page.getByRole("button", { name: "Notify info", exact: true }).click();
  const notices = page.getByRole("region", REGION).getByRole("listitem");
  await page.keyboard.press("F8");
  await expect(notices).toBeFocused();

  await page.getByRole("heading", { name: "loom-front playground" }).click();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.clock.runFor(6200);

  await expect(notices).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test("lets the other notices expire after the one under the pointer is closed, though the pointer never moves again", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A finger does not hover, so it leaves no pointer on a notice.");
  await page.clock.install({ time: 0 });
  await Playground.open(page);
  await page.clock.pauseAt(10_000);
  await page.getByRole("button", { name: "Notify info", exact: true }).click();
  await page.getByRole("button", { name: "Notify success", exact: true }).click();
  const region = page.getByRole("region", REGION);
  const notices = region.getByRole("listitem");

  await notices.first().getByRole("button", { name: "Close" }).click();
  await expect(notices).toHaveCount(1);
  await expect(notices).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect.poll(() => region.evaluate((section) => section.matches(":hover"))).toBe(false);
  await page.clock.runFor(6200);

  await expect(notices).toHaveCount(0);
});

test("returns the focus to the opener after closing two notices in a row with Escape", async ({ page, isMobile }) => {
  test.skip(isMobile, "A phone has no keyboard to press F8 or Escape on.");
  await Playground.open(page);
  await page.getByRole("button", { name: "Notify warning", exact: true }).click();
  const opener = page.getByRole("button", { name: "Notify error", exact: true });
  // Pressed with the keyboard: WebKit gives a clicked button no focus, so there would be nowhere to return to.
  await opener.press("Enter");
  const notices = page.getByRole("region", REGION).getByRole("listitem");

  await page.keyboard.press("F8");
  await page.keyboard.press("Escape");
  await expect(notices).toHaveCount(1);
  await expect(notices).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(notices).toHaveCount(0);
  await expect(opener).toBeFocused();
});
