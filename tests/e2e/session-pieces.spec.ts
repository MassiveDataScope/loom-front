import { expect, test, type Locator, type Page } from "@playwright/test";
import { AxeFindings } from "../support/axe-findings";
import { tabKeys } from "../support/keyboard";
import { StrictSite } from "../support/strict-site";

/** The session pieces on their own page, built for production and served under a strict content security policy. */
let site: StrictSite;

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/session-lab");
});

test.afterAll(async () => {
  await site.stop();
});

const WARNINGS = ["Five minutes left", "45 seconds left", "Extending now", "Maximum length"];

const header = (page: Page) => page.getByRole("banner");
const account = (page: Page) => header(page).getByRole("button", { name: /María/ });
const warning = (page: Page) => page.getByRole("dialog", { name: "Your session is about to close" });

/** The elements that stick out of the viewport's sides, so that a failure says which. */
async function sticksOut(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const out = [...document.querySelectorAll("body *:not(.nt-sr-only)")].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && (box.left < -0.5 || box.right > width + 0.5);
    });
    const found = out.map((element) => `${element.tagName} ${element.textContent?.slice(0, 40)}`);
    return document.documentElement.scrollWidth > width ? ["the page scrolls sideways", ...found] : found;
  });
}

test("works the account menu with the keyboard alone", async ({ page, browserName }) => {
  const tab = tabKeys(browserName);
  await page.goto(site.url);
  // The page can be loaded before React paints it, and a Tab pressed then goes nowhere.
  await expect(account(page)).toBeVisible();
  await page.keyboard.press(tab.forward);
  await expect(account(page)).toBeFocused();
  await expect(account(page)).toHaveCSS("outline-style", "solid");

  await page.keyboard.press("Enter");
  await expect(account(page)).toHaveAttribute("aria-expanded", "true");
  await expect(header(page).getByRole("listitem")).toHaveText([
    "Workspace administrator",
    "Analyst",
    "Data editor",
    "auditor",
  ]);

  await page.keyboard.press(tab.forward);
  await expect(header(page).getByRole("button", { name: "Sign out" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(account(page)).toBeFocused();
  await expect(account(page)).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Space");
  await page.keyboard.press(tab.forward);
  await page.keyboard.press(tab.forward);
  await expect(account(page)).toHaveAttribute("aria-expanded", "false");
});

test("closes the account menu on a press outside, and keeps the focus while signing out", async ({ page }) => {
  await page.goto(site.url);
  await account(page).click();
  await header(page).getByText("Roles").click();
  await expect(account(page)).toHaveAttribute("aria-expanded", "true");
  await page.getByText("Workspace", { exact: true }).click();
  await expect(account(page)).toHaveAttribute("aria-expanded", "false");

  await account(page).click();
  const signOut = header(page).getByRole("button", { name: "Sign out" });
  // Pressed with the keyboard: WebKit gives a clicked button no focus to keep.
  await signOut.press("Enter");
  const busy = header(page).getByRole("button", { name: "Signing out…" });
  await expect(busy).toBeFocused();
  await expect(busy).toHaveAttribute("aria-disabled", "true");
});

test("keeps a long name's button and its panel at the end of the header", async ({ page }) => {
  await page.goto(site.url);
  await account(page).click();
  const end = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return Math.round(box.x + box.width);
  };
  const headerEnd = (await end(header(page))) - 16;
  expect(await end(account(page))).toBe(headerEnd);
  expect(await end(header(page).locator(`[id="${await account(page).getAttribute("aria-controls")}"]`))).toBe(
    headerEnd,
  );
});

test("keeps the account panel inside a 320 px window, and Escape closes it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(site.url);
  await account(page).click();
  const panel = header(page).locator(`[id="${await account(page).getAttribute("aria-controls")}"]`);
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await expect(header(page).getByRole("button", { name: "Sign out" })).toBeInViewport({ ratio: 1 });

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(account(page)).toBeFocused();
});

test("warns without losing the caret, and Escape never signs out", async ({ page, browserName }) => {
  const tab = tabKeys(browserName);
  await page.goto(site.url);
  const notes = page.getByRole("textbox", { name: "Notes" });
  await notes.focus();
  await notes.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(2, 6));
  await page.keyboard.press("F2");

  const stay = warning(page).getByRole("button", { name: "Stay signed in" });
  await expect(stay).toBeFocused();
  await expect(stay).toHaveCSS("outline-style", "solid");
  await page.keyboard.press(tab.back);
  await expect(warning(page).getByRole("button", { name: "Sign out" })).toBeFocused();
  await page.keyboard.press(tab.forward);
  await expect(stay).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(warning(page)).toBeHidden();
  await expect(page.getByText("Outcome: Stayed")).toBeVisible();
  await expect(notes).toBeFocused();
  expect(await notes.evaluate((field: HTMLTextAreaElement) => [field.selectionStart, field.selectionEnd])).toEqual([
    2, 6,
  ]);
});

test("stays open through repeated Escapes while it is extending", async ({ page }) => {
  await page.goto(site.url);
  await page.getByRole("button", { name: "Extending now" }).click();
  for (let press = 0; press < 4; press++) await page.keyboard.press("Escape");
  await warning(page).getByText("Your session is about to close").click();
  for (let press = 0; press < 4; press++) await page.keyboard.press("Escape");
  await expect(warning(page)).toBeVisible();
  await expect(page.getByText("Outcome: Nothing yet")).toBeAttached();
});

test("at the maximum length, closes to go and save", async ({ page }) => {
  await page.goto(site.url);
  const opener = page.getByRole("button", { name: "Maximum length" });
  // Pressed with the keyboard: WebKit gives a clicked button no focus, so there would be nowhere to go back to.
  await opener.press("Enter");
  await expect(warning(page).getByRole("button", { name: "Go back and save" })).toBeFocused();
  await expect(warning(page).getByRole("button", { name: "Stay signed in" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Outcome: Dismissed")).toBeVisible();
  await expect(opener).toBeFocused();
});

test("moves the same sign-in refusal to the other live region the second time", async ({ page }) => {
  await page.goto(site.url);
  const regions = page.locator("form").getByRole("alert");
  await expect(regions).toHaveText(["", ""]);
  await page.getByRole("button", { name: "Rejected" }).click();
  const text = "We could not sign you in. Check your details and try again.";
  await expect(regions).toHaveText(["", text]);
  await page.getByRole("button", { name: "Rejected" }).click();
  await expect(regions).toHaveText([text, ""]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme}: the page, the open menu and each warning`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto(site.url);
    await page.getByRole("button", { name: "Rejected" }).click();
    expect(await AxeFindings.on(page)).toEqual([]);
    await account(page).click();
    expect(await AxeFindings.on(page)).toEqual([]);
    for (const name of WARNINGS) {
      await page.getByRole("button", { name }).click();
      await expect(warning(page)).toBeVisible();
      expect(await AxeFindings.on(page)).toEqual([]);
      const leave = warning(page).getByRole("button", { name: "Sign out" });
      await leave.click();
      await expect(warning(page)).toBeHidden();
    }
  });
}

test("keeps its boxes and its busy state in forced colours", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit has no forced colours mode: it keeps the colours it is given");
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(site.url);
  const message = page.getByRole("alert").getByText(/could not sign you in/);
  await expect(message.locator("..")).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await page.getByRole("button", { name: "Extending now" }).click();
  const busy = warning(page).getByRole("button", { name: "Staying signed in…" });
  const other = warning(page).getByRole("button", { name: "Sign out" });
  const colourOf = (element: Element) => getComputedStyle(element).color;
  expect(await busy.evaluate(colourOf)).not.toBe(await other.evaluate(colourOf));
});

test("fits 360 px, with the menu open and with each warning", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(site.url);
  expect(await sticksOut(page)).toEqual([]);
  await account(page).click();
  expect(await sticksOut(page)).toEqual([]);
  for (const name of WARNINGS) {
    await page.getByRole("button", { name }).click();
    await expect(warning(page)).toBeVisible();
    expect(await sticksOut(page)).toEqual([]);
    await warning(page).getByRole("button", { name: "Sign out" }).click();
  }
});

test.describe("under a finger", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("gives every button 44 px", async ({ page }) => {
    await page.goto(site.url);
    await account(page).tap();
    const small = () =>
      page.getByRole("button").evaluateAll((buttons) =>
        buttons
          .filter((button) => button.getBoundingClientRect().height > 0)
          .filter((button) => button.getBoundingClientRect().height < 44)
          .map((button) => button.textContent),
      );
    expect(await small()).toEqual([]);
    await page.getByRole("button", { name: "Five minutes left" }).tap();
    await expect(warning(page)).toBeVisible();
    expect(await small()).toEqual([]);
  });
});
