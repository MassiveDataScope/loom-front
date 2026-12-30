import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { StrictSite } from "../support/strict-site";
import { tabKeys } from "../support/keyboard";

test.use({ hasTouch: true });

let site: StrictSite;
let violations: string[];

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/span-lab");
});
test.afterAll(async () => site.stop());

test.beforeEach(async ({ page }) => {
  violations = [];
  page.on("console", (message) => message.type() === "error" && violations.push(message.text()));
  page.on("pageerror", (error) => violations.push(error.message));
});
test.afterEach(() => expect(violations).toEqual([]));

/** The lab of one chart with a span, and what a person does to it. */
class SpanLab {
  private constructor(
    private readonly page: Page,
    private readonly name: string,
  ) {}

  static async open(page: Page, scheme: "light" | "dark" = "light", query = ""): Promise<SpanLab> {
    await page.emulateMedia({ colorScheme: scheme });
    // From a blank page: a change of fragment alone would not load the lab again.
    await page.goto("about:blank");
    await page.goto(`${site.url}${query}`);
    await expect(page.locator("canvas.ts-chart-canvas__scene")).toHaveCount(1);
    return new SpanLab(page, "Steps");
  }

  async openDialog(): Promise<SpanLab> {
    await this.page.getByRole("button", { name: "Open dialog" }).click();
    return new SpanLab(this.page, "Steps in a dialog");
  }

  get plot() {
    return this.page.getByRole("application", { name: this.name, exact: true });
  }

  get mark() {
    return this.plot.locator("[data-span-mark]");
  }

  get showAll() {
    return this.page.getByRole("button", { name: "Show all" });
  }

  get span() {
    return this.page.getByText(/^Span: /).last();
  }

  get picked() {
    return this.page.getByText(/^Picked: /).last();
  }

  /** A point of the plot, as a share of its width. */
  async at(share: number): Promise<{ x: number; y: number }> {
    const box = (await this.plot.boundingBox())!;
    return { x: box.x + box.width * share, y: box.y + box.height / 2 };
  }

  /** Presses on one share of the width and moves to another, without letting go. */
  async hold(from: number, to: number): Promise<void> {
    const [start, end] = [await this.at(from), await this.at(to)];
    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.page.mouse.move(end.x, end.y, { steps: 8 });
  }

  async drag(from: number, to: number): Promise<void> {
    await this.hold(from, to);
    await this.page.mouse.up();
  }

  /**
   * The columns of the picture where the series' line and the tint of its fill begin and end, as shares of its width.
   * Only the drawing is read: the title is above it and the legend, whose swatch is of the same blue, below.
   */
  seriesExtents(kind: "area" | "range"): Promise<{ line: [number, number]; fill: [number, number] }> {
    return this.page.evaluate(async (drawn) => {
      const { chart } = window as unknown as { chart: { current: { toImage(): Promise<Blob> } } };
      const bitmap = await createImageBitmap(await chart.current.toImage());
      const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      type Pixel = (red: number, blue: number) => boolean;
      // An area is painted in the first series' blue; a band and its typical value, in ink.
      const looks: Record<typeof drawn, { line: Pixel; fill: Pixel }> = {
        area: { line: (red, blue) => blue - red > 120, fill: (red, blue) => blue - red > 20 && blue - red < 60 },
        range: { line: (red) => red < 60, fill: (red) => red > 190 && red < 230 },
      };
      const extent = (isOf: Pixel): [number, number] => {
        const columns: number[] = [];
        for (let x = 0; x < canvas.width; x += 1) {
          for (let y = Math.floor(canvas.height * 0.1); y < canvas.height * 0.9; y += 1) {
            const at = (y * canvas.width + x) * 4;
            if (isOf(data[at]!, data[at + 2]!)) {
              columns.push(x / canvas.width);
              break;
            }
          }
        }
        return [columns[0] ?? -1, columns.at(-1) ?? -1];
      };
      return { line: extent(looks[drawn].line), fill: extent(looks[drawn].fill) };
    }, kind);
  }

  /** The rows of the picture that the series paints, from 0 at its top to 1 at its foot. */
  seriesHeights(): Promise<{ top: number; foot: number }> {
    return this.page.evaluate(async () => {
      const { chart } = window as unknown as { chart: { current: { toImage(): Promise<Blob> } } };
      const bitmap = await createImageBitmap(await chart.current.toImage());
      const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const rows: number[] = [];
      // The legend's swatch is of the same blue: only the upper part, where the drawing is, is read.
      for (let y = 0; y < canvas.height * 0.85; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const at = (y * canvas.width + x) * 4;
          if (data[at + 2]! - data[at]! > 120) {
            rows.push(y / canvas.height);
            break;
          }
        }
      }
      return { top: rows[0]!, foot: rows.at(-1)! };
    });
  }
}

test("marks a span by dragging, selects nothing with it, and shows all again", async ({ page, browserName }) => {
  const lab = await SpanLab.open(page);

  await lab.hold(0.25, 0.75);
  await expect(lab.mark).toBeVisible();
  const [mark, plot] = [(await lab.mark.boundingBox())!, (await lab.plot.boundingBox())!];
  expect(mark.width / plot.width).toBeGreaterThan(0.45);
  expect(mark.width / plot.width).toBeLessThan(0.55);
  await page.mouse.up();

  await expect(lab.span).toHaveText(/^Span: 2\d to 7\d$/);
  await expect(lab.picked).toHaveText("Picked: nothing");
  await expect(lab.mark).toHaveCount(0);
  expect(await page.evaluate(() => String(getSelection()))).toBe("");

  // A button of its own size, not a bar across the chart.
  const button = (await lab.showAll.boundingBox())!;
  expect(button.width).toBeLessThan(plot.width / 3);

  await lab.showAll.click();
  await expect(lab.span).toHaveText("Span: all");
  // WebKit gives a clicked button no focus, so there is none to hand back; the keyboard's test covers it there.
  if (browserName !== "webkit") await expect(lab.plot).toBeFocused();
});

test("keeps a press and release under 4 px a click", async ({ page }) => {
  const lab = await SpanLab.open(page);
  const { x, y } = await lab.at(0.5);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y);
  await page.mouse.up();

  await expect(lab.picked).toHaveText(/^Picked: \d+$/);
  await expect(lab.span).toHaveText("Span: all");
});

test("ends at what is drawn when the drag leaves the chart to the left, and still selects next", async ({ page }) => {
  const lab = await SpanLab.open(page);
  const start = await lab.at(0.5);

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(0, start.y + 400, { steps: 8 });
  await page.mouse.up();

  await expect(lab.span).toHaveText(/^Span: 0 to [45]\d$/);
  await lab.plot.click();
  await expect(lab.picked).toHaveText(/^Picked: \d+$/);
});

test("drops a drag with Escape and leaves its dialog open", async ({ page }) => {
  const lab = await (await SpanLab.open(page)).openDialog();

  await lab.hold(0.25, 0.75);
  await page.keyboard.press("Escape");
  await expect(lab.mark).toHaveCount(0);
  await page.mouse.up();

  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(lab.span).toHaveText("Span: all");
  await expect(lab.picked).toHaveText("Picked: nothing");
});

for (const [first, second] of [
  ["left", "right"],
  ["right", "left"],
] as const) {
  test(`chooses and selects nothing with two buttons, the ${first} one let go first`, async ({ page }) => {
    const lab = await SpanLab.open(page);

    await lab.hold(0.25, 0.75);
    await page.mouse.down({ button: "right" });
    await expect(lab.mark).toHaveCount(0);
    await page.mouse.up({ button: first });
    await page.mouse.up({ button: second });

    await expect(lab.span).toHaveText("Span: all");
    await expect(lab.picked).toHaveText("Picked: nothing");
    await lab.plot.click();
    await expect(lab.picked).toHaveText(/^Picked: \d+$/);
  });
}

test("is marked and left with the keyboard alone", async ({ page, browserName }) => {
  const lab = await SpanLab.open(page);

  await lab.plot.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByTestId("chart-announcement")).toHaveText("From 0 to 2");
  await page.keyboard.press("Enter");
  await expect(lab.span).toHaveText("Span: 0 to 2");

  await page.keyboard.press(tabKeys(browserName).forward);
  await expect(lab.showAll).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(lab.span).toHaveText("Span: all");
  await expect(lab.plot).toBeFocused();
});

test("keeps the page's own touch action on the plot", async ({ page }) => {
  const lab = await SpanLab.open(page);

  expect(await lab.plot.evaluate((plot) => getComputedStyle(plot).touchAction)).toBe("auto");
});

test("leaves a finger to move the page", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test drag a finger, through its DevTools protocol.");
  const lab = await SpanLab.open(page);
  const [start, end] = [await lab.at(0.25), await lab.at(0.75)];
  const touch = await page.context().newCDPSession(page);

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  for (let step = 1; step <= 8; step += 1) {
    const x = start.x + ((end.x - start.x) * step) / 8;
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: start.y }] });
  }
  await expect(lab.mark).toHaveCount(0);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await expect(lab.span).toHaveText("Span: all");
});

for (const kind of ["area", "range"] as const) {
  test(`cuts the ${kind === "area" ? "area" : "band"} at both edges of the span, on screen and in its image`, async ({
    page,
  }) => {
    const whole = await (await SpanLab.open(page, "light", `#kind=${kind}`)).seriesExtents(kind);

    const lab = await SpanLab.open(page, "light", `#kind=${kind}&span=25,75`);

    await expect(lab.showAll).toBeVisible();
    // With no cut the drawing would run from 30 to 70: a tenth of the width short at each edge.
    for (const part of ["line", "fill"] as const) {
      const cut = await lab.seriesExtents(kind);
      expect(cut[part][0], `${part} is found`).toBeGreaterThan(0);
      expect(Math.abs(cut[part][0] - whole[part][0]), `${part} at the left`).toBeLessThan(0.02);
      expect(Math.abs(cut[part][1] - whole[part][1]), `${part} at the right`).toBeLessThan(0.02);
    }
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`gives the image of the span on screen and passes axe with it, in the ${theme} theme`, async ({ page }) => {
    const lab = await SpanLab.open(page, theme);
    const whole = await lab.seriesHeights();

    await lab.drag(0.7, 0.95);
    await expect(lab.showAll).toBeVisible();
    await expect.poll(async () => (await lab.seriesHeights()).foot).toBeLessThan(whole.foot - 0.3);
    expect((await lab.seriesHeights()).top).toBeCloseTo(whole.top, 1);

    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
