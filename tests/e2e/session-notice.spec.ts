import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { StrictSite } from "../support/strict-site";
import { NoticeServer } from "./notice-server";

/** Short of the ten seconds a call may take, so that no answer is timed out by the test's own jumps. */
const STEP_SECONDS = 5;
const MINUTE = 60;

const server = new NoticeServer();
let site: StrictSite;

/** The person's desk: the pages they have open, and the one clock of the browser and the server. */
class Desk {
  private readonly pages: Page[] = [];

  constructor(private readonly context: BrowserContext) {}

  async open(): Promise<Page> {
    if (this.pages.length === 0) await this.context.clock.install();
    const page = await this.context.newPage();
    this.pages.push(page);
    await page.goto(site.url);
    await expect(page.locator("#session")).toHaveText("open");
    await this.answered();
    return page;
  }

  /** Waits until no page is waiting for the server. */
  async answered(): Promise<void> {
    for (const page of this.pages) {
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { calls: { pending: number } }).calls.pending))
        .toBe(0);
    }
  }

  async pass(seconds: number): Promise<void> {
    for (let left = seconds; left > 0; left -= STEP_SECONDS) {
      const step = Math.min(left, STEP_SECONDS);
      server.pass(step);
      await this.context.clock.runFor(step * 1000);
      await this.answered();
    }
  }

  /** The laptop sleeps: the wall clock and the server go on, and no timer fires. */
  async sleep(seconds: number): Promise<void> {
    server.pass(seconds);
    const now = await this.pages[0]!.evaluate(() => Date.now());
    await this.context.clock.setSystemTime(now + seconds * 1000);
  }

  async type(page: Page, text: string): Promise<void> {
    await page.getByRole("textbox", { name: "Notes" }).pressSequentially(text);
    await this.answered();
  }

  async comeBackTo(page: Page): Promise<void> {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await this.answered();
  }
}

const warning = (page: Page) => page.getByRole("dialog", { name: "Your session is about to close" });

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/session-notice", server.handle);
});
test.afterAll(() => site.stop());
test.beforeEach(() => server.reset());

test("typing for an hour keeps the session, with twelve extensions and one more for the first", async ({ context }) => {
  const desk = new Desk(context);
  const page = await desk.open();
  for (let minute = 0; minute < 60; minute++) {
    await desk.type(page, "a");
    await desk.pass(MINUTE);
  }
  await expect(warning(page)).toBeHidden();
  await expect(page.locator("#session")).toHaveText("open");
  expect(server.asked).toEqual({ account: 1, time: 1, extend: 13 });
});

test("warns when idle, and Stay hides it and keeps what was written", async ({ context }) => {
  const desk = new Desk(context);
  const page = await desk.open();
  await desk.type(page, "half written");
  expect(server.asked.extend).toBe(1);
  // The other keys go when the first interval ends, at minute 5, and the server counts from there.
  await desk.pass(60 * MINUTE - 10);
  await expect(warning(page)).toBeHidden();
  await desk.pass(20);
  await expect(warning(page)).toBeVisible();
  // The last keys of the first interval went when it ended, and that is all the extending there was.
  // One reading on opening, one before warning.
  expect(server.asked).toEqual({ account: 1, time: 2, extend: 2 });

  await page.mouse.move(10, 10);
  await page.mouse.move(200, 200);
  await desk.answered();
  await expect(warning(page)).toBeVisible();
  expect(server.asked.extend).toBe(2);

  await warning(page).getByRole("button", { name: "Stay signed in" }).click();
  await desk.answered();
  await expect(warning(page)).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Notes" })).toHaveValue("half written");
  await expect(page.getByRole("textbox", { name: "Notes" })).toBeFocused();
  expect(server.asked).toEqual({ account: 1, time: 2, extend: 3 });
});

test("asks three times in an idle hour, and then shows the session ended", async ({ context }) => {
  const desk = new Desk(context);
  const page = await desk.open();
  await desk.pass(61 * MINUTE);
  await expect(page.locator("#session")).toHaveText("ended expired");
  await expect(warning(page)).toBeHidden();
  // Opening, the warning falling due, the last minute and the end.
  expect(server.asked.time).toBe(4);
  expect(server.asked.extend).toBe(0);
  const asked = { ...server.asked };
  await desk.pass(10 * MINUTE);
  expect(server.asked).toEqual(asked);
});

test("activity in one tab prevents the warning in the other", async ({ context }) => {
  const desk = new Desk(context);
  const first = await desk.open();
  const second = await desk.open();
  await desk.pass(50 * MINUTE);
  await desk.type(first, "a");
  await desk.pass(6 * MINUTE);
  await expect(warning(second)).toBeHidden();
  await expect(warning(first)).toBeHidden();
  // Readings: each tab's opening, and the first again on hearing the second start. Times: both openings and the
  // second tab's check before warning, which found the first tab's extension.
  expect(server.asked).toEqual({ account: 3, time: 3, extend: 1 });
});

test("at the maximum length, offers no way to stay", async ({ context }) => {
  server.reset(20 * MINUTE);
  const desk = new Desk(context);
  const page = await desk.open();
  await desk.pass(16 * MINUTE);
  await expect(warning(page).getByRole("button", { name: "Go back and save" })).toBeVisible();
  await expect(warning(page).getByRole("button", { name: "Stay signed in" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(warning(page)).toBeHidden();
  await desk.type(page, "saving");
  await desk.pass(2 * MINUTE);
  await expect(warning(page)).toBeHidden();
  expect(server.asked.extend).toBe(0);
});

test("notices on return a session closed from another product", async ({ context }) => {
  const desk = new Desk(context);
  const page = await desk.open();
  server.endSession();
  await desk.pass(4 * MINUTE);
  await desk.comeBackTo(page);
  expect(server.asked.time).toBe(1);
  await desk.pass(2 * MINUTE);
  await expect(page.locator("#session")).toHaveText("open");

  await desk.comeBackTo(page);
  await expect(page.locator("#session")).toHaveText("ended expired");
  expect(server.asked.time).toBe(2);
  expect(server.asked.extend).toBe(0);
});

test("asks before anything when it wakes past the deadline", async ({ context }) => {
  const desk = new Desk(context);
  const page = await desk.open();
  await desk.sleep(70 * MINUTE);
  await desk.comeBackTo(page);
  await expect(page.locator("#session")).toHaveText("ended expired");
  expect(server.asked.time).toBe(2);
});
