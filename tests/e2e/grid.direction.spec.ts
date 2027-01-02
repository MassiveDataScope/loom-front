import { expect, test, type Locator, type Page } from "@playwright/test";
import { StrictSite } from "../support/strict-site";

let site: StrictSite;
test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/grid-lab");
});
test.afterAll(async () => {
  await site.stop();
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(`${site.url}#rtl`);
  await expect(cell(page, 1, 0)).toBeVisible();
});

const cell = (page: Page, row: number, column: number) => page.locator(`[data-row="${row}"][data-column="${column}"]`);
const header = (page: Page, column: number) => cell(page, -1, column);

async function edgesOf(box: Locator) {
  const { x, width } = (await box.boundingBox())!;
  return { left: Math.round(x), right: Math.round(x + width), width: Math.round(width) };
}

test("lays its columns out from the right, each under its header", async ({ page }) => {
  const gutter = await edgesOf(page.getByRole("row").nth(1).locator("[aria-hidden]").first());
  const first = await edgesOf(cell(page, 1, 0));
  const second = await edgesOf(cell(page, 1, 1));

  expect(first.right).toBe(gutter.left);
  expect(second.right).toBe(first.left);
  expect(await edgesOf(header(page, 1))).toEqual(second);
});

test("keeps the minus before its number, and numbers and text at opposite sides", async ({ page }) => {
  const edgesOfText = (place: Locator, from: number, to: number) =>
    place.evaluate(
      (element, [start, end]) => {
        const range = document.createRange();
        range.setStart(element.firstChild!, start!);
        range.setEnd(element.firstChild!, end!);
        const text = range.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        return { left: text.left - box.left, right: box.right - text.right };
      },
      [from, to],
    );

  await expect(cell(page, 9, 1)).toHaveText("-8");
  const minus = await edgesOfText(cell(page, 9, 1), 0, 1);
  const digit = await edgesOfText(cell(page, 9, 1), 1, 2);
  expect(minus.left).toBeLessThan(digit.left);
  expect(minus.left).toBeLessThan(20);
  expect((await edgesOfText(cell(page, 9, 0), 0, 6)).right).toBeLessThan(20);

  await cell(page, 9, 1).dblclick();
  const exact = page.getByRole("dialog").getByText("-8");
  expect((await edgesOfText(exact, 0, 1)).left).toBeLessThan((await edgesOfText(exact, 1, 2)).left);
});

test("brings the columns scrolled to, with the first one still in view", async ({ page }) => {
  const frozen = await edgesOf(cell(page, 1, 0));

  await page.getByRole("grid").evaluate((element) => element.scrollTo(-4000, 0));

  await expect(cell(page, 1, 25)).toBeInViewport({ ratio: 1 });
  expect(await edgesOf(cell(page, 1, 0))).toEqual(frozen);
});

test("moves the focus and resizes the way the arrow points", async ({ page }) => {
  await cell(page, 1, 0).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, 1, 1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 1, 0)).toBeFocused();
  await page.keyboard.press("End");
  await expect(cell(page, 1, 59)).toBeFocused();
  await expect(cell(page, 1, 59)).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Home");

  await header(page, 0).focus();
  const before = await edgesOf(header(page, 0));
  await page.keyboard.press("Shift+ArrowLeft");
  await expect.poll(async () => (await edgesOf(header(page, 0))).width).toBe(before.width + 16);
});

test("follows the pointer that drags a column's edge", async ({ page }) => {
  const before = await edgesOf(header(page, 0));
  const y = (await header(page, 0).boundingBox())!.y + 10;

  await page.mouse.move(before.left + 3, y);
  await page.mouse.down();
  await page.mouse.move(before.left - 37, y);
  await page.mouse.up();

  await expect
    .poll(async () => edgesOf(header(page, 0)))
    .toEqual({
      left: before.left - 40,
      right: before.right,
      width: before.width + 40,
    });
});

test("turns round when the page does, as on a change of language", async ({ page }) => {
  const fromTheRight = await edgesOf(cell(page, 1, 1));

  await page.evaluate(() => (document.documentElement.dir = "ltr"));
  await expect.poll(async () => (await edgesOf(cell(page, 1, 1))).left).toBe(900 - fromTheRight.right);

  await page.evaluate(() => (document.documentElement.dir = "rtl"));
  await expect.poll(async () => edgesOf(cell(page, 1, 1))).toEqual(fromTheRight);
});
