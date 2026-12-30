import { expect, test, type Locator, type Page } from "@playwright/test";
import { AxeFindings } from "../support/axe-findings";
import { StrictSite } from "../support/strict-site";

/** The forms and the confirmation of the playground, built for production and served under a strict CSP. */
class BookingPage {
  constructor(private readonly page: Page) {}

  get guest() {
    return this.page.getByRole("textbox", { name: "Guest" });
  }

  get dialog() {
    return this.page.getByRole("dialog", { name: "Cancel this booking?" });
  }

  get opener() {
    return this.page.getByRole("button", { name: "Cancel the booking" });
  }

  get confirm() {
    return this.dialog.getByRole("button", { name: "Cancel it" });
  }

  async askAllViolations(): Promise<void> {
    await this.page.getByRole("checkbox", { name: "Confirm by email" }).check();
    await this.page.getByRole("button", { name: "Book", exact: true }).click();
    await expect(this.page.getByText("Not an address")).toBeVisible();
  }
}

let site: StrictSite;
const refused: string[] = [];

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/form-lab");
});

test.afterAll(async () => {
  await site.stop();
});

test.beforeEach(async ({ page }) => {
  refused.length = 0;
  page.on("console", (message) => {
    if (message.type() === "error") refused.push(message.text());
  });
  page.on("pageerror", (error) => refused.push(error.message));
  // A button changing state fades between its colours, and axe measures whatever it finds half way.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(site.url);
});

test.afterEach(() => {
  expect(refused).toEqual([]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("has no WCAG A/AA violations, refused fields and dialog included", async ({ page }) => {
      const booking = new BookingPage(page);
      expect(await AxeFindings.on(page)).toEqual([]);

      await booking.askAllViolations();
      expect(await AxeFindings.on(page)).toEqual([]);

      await booking.opener.click();
      await booking.confirm.click();
      await expect(booking.dialog.getByRole("alert")).toContainText("penalty");
      expect(await AxeFindings.on(page)).toEqual([]);
    });
  });
}

test.describe("on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "These check a phone's viewport and its touch screen.");

  test("keeps the fields within the screen and large enough for a finger", async ({ page }) => {
    const booking = new BookingPage(page);

    const box = await booking.guest.boundingBox();
    const fontSize = await booking.guest.evaluate((input) => getComputedStyle(input).fontSize);

    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(fontSize).toBe("16px");
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
});

test("draws the select as tall as the text field beside it, and taller when its text grows", async ({ page }) => {
  const booking = new BookingPage(page);
  const room = page.getByRole("combobox", { name: "Room" });
  const heightOf = async (field: Locator) => (await field.boundingBox())!.height;

  expect(await heightOf(room)).toBeCloseTo(await heightOf(booking.guest), 2);

  await room.evaluate((select: HTMLSelectElement) => (select.size = 1));
  expect(await heightOf(room)).toBeCloseTo(await heightOf(booking.guest), 2);

  await room.evaluate((select: HTMLSelectElement) => (select.style.fontSize = "3rem"));
  expect(await heightOf(room)).toBeGreaterThanOrEqual(48 * 1.2);
});

test("is filled and sent with the keyboard, and the focus goes to the first refused field", async ({ page }) => {
  const booking = new BookingPage(page);
  // The page loads before React draws the form, and a Tab in between reaches nothing.
  await expect(booking.guest).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(booking.guest).toBeFocused();
  await page.keyboard.type("Ana");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("alert")).toContainText("email Not an address");
  await expect(page.getByRole("alert")).toContainText("credit Not enough left");
  await expect(booking.guest).toBeFocused();
  await expect(booking.guest).toHaveAccessibleDescription("As on the passport No guest of this name");
});

test("opens the confirmation on its first field, confirms on Enter and returns the focus on Escape", async ({
  page,
}) => {
  const booking = new BookingPage(page);
  await booking.opener.focus();
  await page.keyboard.press("Enter");
  await expect(booking.dialog.getByRole("radio", { name: "Plans changed" })).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(booking.dialog.getByRole("alert")).toContainText("penalty");
  await expect(booking.dialog.getByRole("alert")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(booking.dialog).toBeHidden();
  await expect(booking.opener).toBeFocused();
});

test("cannot be left while busy, neither by Escape twice nor by a press outside, and sends once", async ({ page }) => {
  const booking = new BookingPage(page);
  await booking.opener.click();
  // Held open: the answer only comes when this test lets the page's clock run.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await booking.confirm.evaluate((button: HTMLButtonElement) => {
    button.focus();
    button.click();
    button.click();
  });
  await expect(booking.confirm).toHaveAttribute("aria-disabled", "true");
  await expect(booking.confirm).toBeFocused();

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(booking.dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // Pressed from the page: a paused clock also stops the frames a Playwright click waits for.
  await booking.dialog.getByRole("button", { name: "Keep it" }).dispatchEvent("click");
  await expect(booking.dialog).toBeVisible();

  await page.clock.runFor(1000);
  await expect(booking.dialog.getByRole("alert")).toContainText("penalty");
});

test("keeps fields, errors and the busy button told apart in forced colours", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit has no forced colours mode: it keeps the colours it is given");
  await page.emulateMedia({ forcedColors: "active" });
  const booking = new BookingPage(page);
  await booking.askAllViolations();

  const borderWidth = (name: string) =>
    page.getByRole("textbox", { name }).evaluate((input) => getComputedStyle(input).borderTopWidth);
  expect(await borderWidth("Guest")).toBe("2px");
  await expect(page.getByRole("alert")).toHaveCSS("border-top-style", "solid");
  await expect(page.getByRole("alert")).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  expect(await AxeFindings.on(page)).toEqual([]);
});
