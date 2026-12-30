import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Playground } from "../support/playground";

const OUTAGE_MS = 10_000;
/** Longer than the longest wait between two attempts. */
const LONGEST_WAIT_MS = 31_000;
const ROW_HEIGHT = 28;

/** The "Live data" panel, as a person uses it. */
class LivePanel {
  readonly grid: Locator;
  readonly status: Locator;

  constructor(private readonly page: Page) {
    this.grid = page.getByRole("grid", { name: "Live readings" });
    this.status = page.getByRole("status", { name: "Live connection" });
  }

  async press(name: string): Promise<void> {
    await this.page.getByRole("button", { name, exact: true }).click();
  }

  /** Sends without taking the focus from where it is. */
  async sendInBackground(name: string): Promise<void> {
    await this.page.getByRole("button", { name, exact: true }).dispatchEvent("click");
  }

  async connect(): Promise<void> {
    await this.press("Connect");
    await expect(this.status).toContainText("open");
  }

  cell(text: string): Locator {
    return this.grid.getByRole("gridcell", { name: text, exact: true }).first();
  }
}

test("misses and repeats no row over a cut of 10 seconds (SC-006)", async ({ page }) => {
  await page.clock.install();
  await Playground.open(page);
  const live = new LivePanel(page);
  await live.connect();
  for (let count = 0; count < 3; count += 1) await live.press("Send 1 reading");
  await page.clock.runFor(100);
  await expect(live.grid).toHaveAttribute("aria-rowcount", "4");

  await live.press("Cut the network");
  await expect(live.status).toContainText("retrying");
  for (let count = 0; count < 3; count += 1) await live.press("Send 1 reading");
  await page.clock.runFor(OUTAGE_MS);
  await expect(live.grid).toHaveAttribute("aria-rowcount", "4");

  await live.press("Restore the network");
  await page.clock.runFor(LONGEST_WAIT_MS);
  await expect(live.status).toContainText("open");
  await expect(live.grid).toHaveAttribute("aria-rowcount", "7");
  // Cell by cell: a row's text puts no separator between its cells in WebKit, so the id would run into the next one.
  const readings = await live.grid.getByRole("gridcell", { name: /^reading-\d+$/ }).allInnerTexts();
  expect(readings).toEqual([1, 2, 3, 4, 5, 6].map((number) => `reading-${number}`));
});

test("stops asking when the credential is refused", async ({ page }) => {
  await Playground.open(page);
  const live = new LivePanel(page);
  await live.press("Refuse the credential");
  await live.press("Connect");
  await expect(live.status).toContainText("failed");
});

test("keeps the reader on the same row, at the same height, while old rows leave", async ({ page }) => {
  await Playground.open(page);
  const live = new LivePanel(page);
  await live.connect();
  for (let count = 0; count < 5; count += 1) await live.press("Send 100 readings");
  await expect(live.grid).toHaveAttribute("aria-rowcount", "501");
  await live.grid.evaluate((grid, top) => grid.scrollTo({ top }), 300 * ROW_HEIGHT);
  const read = live.cell("reading-303");
  await read.click();
  await expect(read).toBeFocused();
  const before = await read.boundingBox();

  await live.sendInBackground("Send 100 readings");
  await expect(live.grid.getByText("reading-301", { exact: true })).toBeVisible();
  await expect(page.getByText("Last event: reading-600")).toBeVisible();

  await expect(read).toBeFocused();
  expect(await read.boundingBox()).toEqual(before);
});

test("starts the stream on its own, and shows the newest readings with their whole time", async ({ page }) => {
  await Playground.open(page);
  const live = new LivePanel(page);
  await live.press("Start a steady stream");
  await expect(live.status).toContainText("open");
  await live.sendInBackground("Send 100 readings");
  await expect.poll(async () => Number(await live.grid.getAttribute("aria-rowcount"))).toBeGreaterThan(105);
  await live.press("Stop the steady stream");

  const newest = (await page.getByText(/^Last event: /).innerText()).replace("Last event: ", "");
  await live.grid.scrollIntoViewIfNeeded();
  await expect(live.cell(newest)).toBeInViewport();
  const time = live.grid.getByRole("gridcell", { name: /^\d{4}-.*Z$/ }).last();
  expect(await time.evaluate((cell) => cell.scrollWidth <= cell.clientWidth)).toBe(true);
});

test("repaints at most once a frame through a burst (FR-024)", async ({ page }) => {
  await Playground.open(page);
  const live = new LivePanel(page);
  await live.connect();
  await page.evaluate(() => {
    const counts = { frames: 0, changes: 0 };
    Object.assign(window, { counts });
    const grid = document.querySelector('[role="grid"][aria-label="Live readings"]');
    new MutationObserver(() => (counts.changes += 1)).observe(grid!, {
      attributes: true,
      attributeFilter: ["aria-rowcount"],
    });
    const tick = () => {
      counts.frames += 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await live.press("Start a steady stream");
  await live.press("Send 100 readings");
  await expect.poll(async () => Number(await live.grid.getAttribute("aria-rowcount"))).toBeGreaterThan(100);
  await live.press("Stop the steady stream");
  const { frames, changes } = await page.evaluate(
    () => (window as unknown as { counts: { frames: number; changes: number } }).counts,
  );
  expect(changes).toBeGreaterThan(0);
  expect(changes).toBeLessThanOrEqual(frames);
});

for (const theme of ["light", "dark"] as const) {
  test(`passes axe with live rows, in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    await Playground.open(page);
    const live = new LivePanel(page);
    await live.connect();
    await live.press("Send 100 readings");
    await expect(live.grid).toHaveAttribute("aria-rowcount", "101");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
