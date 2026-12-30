import { writeFile } from "node:fs/promises";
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

  get passengers() {
    return this.page.getByLabel("Passenger list");
  }

  get register() {
    return this.page.getByRole("button", { name: "Register luggage" });
  }

  /** What a submission of the luggage form would carry in the file field: name and bytes of each file. */
  async sentFiles(): Promise<string[]> {
    return this.page.getByRole("form", { name: "Luggage" }).evaluate((form: HTMLFormElement) =>
      new FormData(form)
        .getAll("passengers")
        .filter((each) => each instanceof File && each.name !== "")
        .map((each) => `${(each as File).name}:${(each as File).size}`),
    );
  }

  /**
   * Gives the input files the way a drop does, past the chooser's `accept` filter. A page's script may not drop for
   * real: this assigns the list and fires what the engine fires.
   */
  async hand(...names: string[]): Promise<void> {
    await this.passengers.evaluate((input: HTMLInputElement, given) => {
      const transfer = new DataTransfer();
      for (const name of given) transfer.items.add(new File(["x"], name));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, names);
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

test("sends a chosen file that does, and never one of the wrong type or too heavy", async ({ page }) => {
  const booking = new BookingPage(page);
  const chosen = (name: string, bytes: number) => ({ name, mimeType: "text/csv", buffer: Buffer.alloc(bytes, "x") });

  await booking.passengers.setInputFiles(chosen("list.csv", 1000));
  expect(await booking.sentFiles()).toEqual(["list.csv:1000"]);

  await booking.passengers.setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from("png") });
  await expect(booking.passengers).toHaveAccessibleDescription(/me\.png is not an accepted type\./);
  expect(await booking.sentFiles()).toEqual([]);
  await expect(booking.passengers).toHaveValue("");

  await booking.passengers.setInputFiles(chosen("big.csv", 1001));
  await expect(booking.passengers).toHaveAccessibleDescription(/big\.csv is over the limit of 1,000 bytes\./);
  expect(await booking.sentFiles()).toEqual([]);
  expect(await AxeFindings.on(page)).toEqual([]);

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(booking.passengers).not.toHaveAttribute("aria-invalid", "true");
  await expect(booking.passengers).toHaveAccessibleDescription("A CSV of 1,000 bytes at most");
});

test("refuses a file that reaches the input without passing the chooser, and takes one that does", async ({ page }) => {
  const booking = new BookingPage(page);

  await booking.hand("list.csv");
  expect(await booking.sentFiles()).toEqual(["list.csv:1"]);

  await booking.hand("me.png");
  await expect(booking.passengers).toHaveAccessibleDescription(/me\.png is not an accepted type/);
  expect(await booking.sentFiles()).toEqual([]);
});

test("takes and refuses files really dropped on the input", async ({ page, browserName, isMobile }, testInfo) => {
  test.skip(
    browserName !== "chromium" || isMobile,
    "Only Chromium lets a test drop a file from outside the page, through its DevTools protocol, and a phone drags none",
  );
  const booking = new BookingPage(page);
  const [list, photo] = [testInfo.outputPath("list.csv"), testInfo.outputPath("me.png")];
  await writeFile(list, "name\nAna\n");
  await writeFile(photo, "png");
  const session = await page.context().newCDPSession(page);
  const drop = async (file: string) => {
    await booking.passengers.scrollIntoViewIfNeeded();
    const box = (await booking.passengers.boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const data = { items: [], files: [file], dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"] as const) {
      await session.send("Input.dispatchDragEvent", { type, ...at, data });
    }
  };

  await drop(list);
  await expect.poll(() => booking.sentFiles()).toEqual(["list.csv:9"]);

  await drop(photo);
  await expect(booking.passengers).toHaveAccessibleDescription(/me\.png is not an accepted type/);
  expect(await booking.sentFiles()).toEqual([]);
});

test("moves the focus to the area, the number or the file the server refuses", async ({ page }) => {
  for (const [field, label] of [
    ["memo", "Memo"],
    ["load", "Load"],
    ["manifest", "Manifest"],
  ] as const) {
    await page.getByRole("button", { name: `Refuse ${field}` }).click();

    const control = page.getByLabel(label, { exact: true });
    await expect(control).toBeFocused();
    await expect(control).toHaveAccessibleDescription(field === "load" ? "t Refused" : "Refused");
  }
});

test("keeps a busy button focused, deaf to a press and to Enter in a field", async ({ page }) => {
  const booking = new BookingPage(page);
  const weight = page.getByRole("textbox", { name: "Weight" });
  await booking.register.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    document.addEventListener("submit", () => (document.body.dataset.sent = `${document.body.dataset.sent ?? ""}+`), {
      capture: true,
    });
  });
  // Held open: the answer only comes when this test lets the page's clock run.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);

  await weight.focus();
  await page.keyboard.press("Enter");
  await expect(booking.register).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await booking.register.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await booking.register.dispatchEvent("click");

  await expect(booking.register).toBeFocused();
  await expect(page.locator("body")).toHaveAttribute("data-sent", "+");
  await page.clock.runFor(1000);
  await expect(booking.register).not.toHaveAttribute("aria-disabled");
});

test("draws the new fields as tall and as aligned as the text field beside them", async ({ page, isMobile }) => {
  const booking = new BookingPage(page);
  const boxOf = async (field: Locator) => (await field.boundingBox())!;
  const tag = await boxOf(page.getByRole("textbox", { name: "Tag" }));
  const weight = await boxOf(page.getByRole("textbox", { name: "Weight" }));

  expect(weight.height).toBeCloseTo(tag.height, 2);
  // A phone is too narrow for the two side by side: the row wraps them.
  if (!isMobile) expect(weight.y).toBeCloseTo(tag.y, 2);
  expect((await boxOf(booking.passengers)).height).toBeCloseTo(tag.height, 2);
  expect((await boxOf(page.getByRole("textbox", { name: "Notes" }))).height).toBeGreaterThanOrEqual(tag.height);
});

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
