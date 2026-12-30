import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { PictureProbe, type PictureReading, type Rgb } from "../support/chart-picture-probe";
import { StrictSite } from "../support/strict-site";
import { Playground } from "../support/playground";

test.use({ deviceScaleFactor: 2, viewport: { width: 700, height: 900 } });

const SERIES_1: Record<"light" | "dark", Rgb> = { light: [37, 125, 224], dark: [51, 140, 237] };
const WARNING_SURFACE: Record<"light" | "dark", Rgb> = { light: [251, 240, 220], dark: [46, 34, 16] };
const GROUND: Record<"light" | "dark", Rgb> = { light: [255, 255, 255], dark: [26, 26, 26] };

/** Where the pictures are left to be looked at, when asked. */
const PICTURES = process.env.PICTURES;

interface Shown {
  readonly charts: Record<string, { readonly current: { toImage(): Promise<Blob | null> } }>;
}

let site: StrictSite;
let violations: string[];

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/image-lab");
});
test.afterAll(async () => site.stop());

test.beforeEach(async ({ page }) => {
  violations = [];
  page.on("console", (message) => message.type() === "error" && violations.push(message.text()));
  page.on("pageerror", (error) => violations.push(error.message));
});
test.afterEach(() => expect(violations).toEqual([]));

/** The lab of charts and the pictures taken of it. */
class ImageLab {
  static async open(page: Page, scheme: "light" | "dark", forcedColors: "none" | "active" = "none"): Promise<void> {
    await page.emulateMedia({ colorScheme: scheme, forcedColors });
    await page.goto(site.url);
    await expect(page.locator("canvas.ts-chart-canvas__scene")).toHaveCount(8);
  }

  static async keep(name: string, reading: PictureReading): Promise<void> {
    if (!PICTURES) return;
    await mkdir(PICTURES, { recursive: true });
    await writeFile(`${PICTURES}/${name}.png`, reading.bytes);
  }

  /** Whether the first line of the title has ink against each margin. */
  static inkAcrossTitle(page: Page, reading: PictureReading): Promise<{ isAtLeft: boolean; isAtRight: boolean }> {
    return page.evaluate(async (png) => {
      const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      // The first line: 40 device pixels under the margin of 24; its ends: 40 pixels inside each margin.
      const isInked = (x: number) => context.getImageData(x, 24, 40, 40).data.some((value) => value < 128);
      return { isAtLeft: isInked(24), isAtRight: isInked(bitmap.width - 64) };
    }, reading.bytes.toString("base64"));
  }

  /** The picture as wide as the drawing and its margins, with the drawing copied pixel for pixel. */
  static expectWhole(reading: PictureReading): void {
    expect(reading.width).toBe(reading.drawing.width + 2 * 24);
    expect(reading.drawingTop).toBeGreaterThan(24);
    expect(reading.height).toBeGreaterThanOrEqual(reading.drawingTop + reading.drawing.height + 24);
    expect(reading.inkInMargins).toBe(0);
  }
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test("is the drawing on the theme's ground, with its title and legend", async ({ page }) => {
      await ImageLab.open(page, scheme);

      const reading = (await PictureProbe.read(page, "bar", [SERIES_1[scheme]]))!;

      await ImageLab.keep(`bar-${scheme}`, reading);
      ImageLab.expectWhole(reading);
      expect(reading.corner).toEqual(GROUND[scheme]);
      expect(reading.linesAbove).toBe(1);
      expect(reading.inside[0]).toBeGreaterThan(10_000);
      // The sample of the series in the legend: 32 by 12 pixels, at twice that.
      expect(reading.below[0]).toBeGreaterThan(1000);
      expect(reading.below[0]).toBeLessThan(4000);
    });

    test("breaks a long label into lines and says the data is partial", async ({ page }) => {
      await ImageLab.open(page, scheme);

      const reading = (await PictureProbe.read(page, "long", [WARNING_SURFACE[scheme]]))!;

      await ImageLab.keep(`partial-long-${scheme}`, reading);
      ImageLab.expectWhole(reading);
      expect(reading.linesAbove).toBeGreaterThanOrEqual(4);
      expect(reading.above[0]).toBeGreaterThan(5000);
    });

    test("carries the scale of a heatmap, the states of a timeline and the note of a histogram", async ({ page }) => {
      await ImageLab.open(page, scheme);

      for (const name of ["heatmap", "timeline", "histogram", "line"]) {
        const reading = (await PictureProbe.read(page, name))!;
        await ImageLab.keep(`${name}-${scheme}`, reading);
        ImageLab.expectWhole(reading);
        expect(reading.height).toBeGreaterThan(reading.drawingTop + reading.drawing.height + 40);
      }
    });
  });
}

test("takes the theme of the moment it is asked, not of when it was drawn", async ({ page }) => {
  await ImageLab.open(page, "light");

  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  const reading = (await PictureProbe.read(page, "bar", [SERIES_1.dark, SERIES_1.light]))!;

  ImageLab.expectWhole(reading);
  expect(reading.corner).toEqual(GROUND.dark);
  expect(reading.inside[0]).toBeGreaterThan(10_000);
  expect(reading.inside[1]).toBe(0);
});

test("is drawn in the system's tones under forced colours", async ({ page }) => {
  await ImageLab.open(page, "light", "active");

  for (const name of ["bar", "long", "heatmap", "timeline"]) {
    const reading = (await PictureProbe.read(page, name, [SERIES_1.light, [0, 0, 0]]))!;
    await ImageLab.keep(`${name}-forced`, reading);
    ImageLab.expectWhole(reading);
    expect(reading.corner).toEqual([255, 255, 255]);
    expect([...reading.above, ...reading.inside, ...reading.below].filter((_, i) => i % 2 === 0)).toEqual([0, 0, 0]);
    expect(reading.below[1]).toBeGreaterThan(200);
  }
});

test("reads from right to left as the chart does", async ({ page }) => {
  await ImageLab.open(page, "light");

  for (const name of ["arabic", "arabicBars"]) {
    const reading = (await PictureProbe.read(page, name))!;
    await ImageLab.keep(`${name}-rtl`, reading);
    ImageLab.expectWhole(reading);
    // The title is against the right margin, and the left of its line is bare ground.
    expect(await ImageLab.inkAcrossTitle(page, reading)).toEqual({ isAtLeft: false, isAtRight: true });
  }
});

test("is null when a container hides the chart", async ({ page }) => {
  await ImageLab.open(page, "light");

  for (const [property, value] of [
    ["display", "none"],
    ["visibility", "hidden"],
    ["width", "0px"],
  ] as const) {
    const picture = await page.evaluate(
      async ([name, hidden]) => {
        const root = document.getElementById("root")!;
        root.style.setProperty(name, hidden);
        const taken = await (window as unknown as Shown).charts.bar!.current.toImage();
        root.style.removeProperty(name);
        return taken === null;
      },
      [property, value] as const,
    );
    expect(picture, property).toBe(true);
  }
});

test("is null when nothing is drawn", async ({ page }) => {
  await ImageLab.open(page, "light");

  expect(await page.evaluate(() => (window as unknown as Shown).charts.idle!.current.toImage())).toBe(null);
});

test("is downloaded from the playground", async ({ page }) => {
  await Playground.open(page);
  const charts = page.getByRole("region", { name: "Charts" });

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    charts.getByRole("button", { name: "Download image" }).click(),
  ]);

  expect(download.suggestedFilename()).toBe("chart.png");
  const bytes = await readFile((await download.path())!);
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
});
