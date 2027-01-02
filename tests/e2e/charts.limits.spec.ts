import { expect, test, type Page } from "@playwright/test";
import { StrictSite } from "../support/strict-site";
import { Playground } from "../support/playground";

/** The spec asks for a minute; the suite runs a shorter stretch unless told otherwise. */
const SECONDS = Number(process.env.CHART_SOAK_SECONDS ?? 15);
const LONGEST_BLOCK_MS = 100;

let site: StrictSite;
test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/chart-lab");
});
test.afterAll(async () => {
  await site.stop();
});

/** Keeps, for each canvas, the texts and the dash patterns of its latest drawing. */
const recordDrawing = (page: Page) =>
  page.addInitScript(() => {
    interface Text {
      text: string;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }
    type Recorded = HTMLCanvasElement & { texts?: Text[]; dashes?: Set<string> };
    const context = CanvasRenderingContext2D.prototype;
    const { clearRect, fillText, setLineDash } = context;
    context.clearRect = function (...args) {
      const canvas = this.canvas as Recorded;
      canvas.texts = [];
      canvas.dashes = new Set();
      clearRect.apply(this, args);
    };
    context.setLineDash = function (dash) {
      const lengths = Array.from(dash);
      if (lengths.length > 0) (this.canvas as Recorded).dashes?.add(lengths.join(" "));
      setLineDash.call(this, dash);
    };
    context.fillText = function (text, x, y, ...rest) {
      const { a, d, e, f } = this.getTransform();
      const width = this.measureText(text).width;
      const shift = this.textAlign === "center" ? width / 2 : ["right", "end"].includes(this.textAlign) ? width : 0;
      const size = parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)?.[1] ?? "12");
      const middle = this.textBaseline === "middle" ? 0 : this.textBaseline === "hanging" ? size / 2 : -size / 2;
      (this.canvas as Recorded).texts?.push({
        text,
        left: (x - shift) * a + e,
        right: (x - shift + width) * a + e,
        top: (y + middle - size * 0.4) * d + f,
        bottom: (y + middle + size * 0.4) * d + f,
      });
      fillText.call(this, text, x, y, ...rest);
    };
  });

/** CI runs these on their own, one at a time: another test on the same machine would be timed with them. */
const TIMED = { tag: "@timed" };

/** Labels that only touch can measure as overlapping by a rounding error, as they do in WebKit. */
const TOUCHING = 0.01;

/** What is wrong with the labels drawn: one outside its drawing, or over another. */
const labelFaults = (page: Page) =>
  page.getByRole("application").evaluateAll(
    (plots, touching) =>
      plots.flatMap((plot, chart) => {
        const found: string[] = [];
        let seen = 0;
        for (const canvas of plot.querySelectorAll("canvas")) {
          const texts =
            (
              canvas as unknown as {
                texts?: { text: string; left: number; right: number; top: number; bottom: number }[];
              }
            ).texts ?? [];
          seen += texts.length;
          texts.forEach((one, index) => {
            if (one.left < -1 || one.right > canvas.width + 1) found.push(`${chart}: "${one.text}" overflows`);
            for (const other of texts.slice(index + 1)) {
              const across = Math.min(one.right, other.right) - Math.max(one.left, other.left);
              const down = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
              if (across > touching && down > touching) found.push(`${chart}: "${one.text}" over "${other.text}"`);
            }
          });
        }
        return seen === 0 ? [`${chart}: no label was recorded`] : found;
      }),
    TOUCHING,
  );

test("keeps every axis label inside the drawing and clear of the others at 360 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await recordDrawing(page);
  await page.goto(`${site.url}#labels`);
  await expect(page.getByRole("application")).toHaveCount(5);

  const faults = await labelFaults(page);

  expect(faults).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("keeps the labels of the later kinds inside and clear of each other at 360 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await recordDrawing(page);
  await page.goto(`${site.url}#morelabels`);
  await expect(page.getByRole("application")).toHaveCount(4);

  expect(await labelFaults(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("prints the drawing with its dash patterns", async ({ page }) => {
  await recordDrawing(page);
  await Playground.open(page);
  const plot = page.getByRole("application", { name: "Load over time" });
  await page.getByRole("group", { name: "Sample" }).getByRole("button", { name: "Three series" }).click();
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 800, height: 700 });

  await expect(plot.locator("canvas").first()).toBeVisible();
  await expect
    .poll(() =>
      plot
        .locator("canvas")
        .evaluateAll((canvases) => [
          ...new Set(canvases.flatMap((canvas) => [...((canvas as unknown as { dashes?: Set<string> }).dashes ?? [])])),
        ]),
    )
    .toEqual(expect.arrayContaining(["6 4", "2 3"]));
});

test("draws 100,000 rows in under a second and keeps both extremes", TIMED, async ({ page }) => {
  await page.goto(`${site.url}#big`);
  await page.waitForFunction(() => "draw" in window);

  const milliseconds = await page.evaluate(() => (window as unknown as { draw(): Promise<number> }).draw());

  console.log(`100,000 rows drawn in ${milliseconds.toFixed(0)} ms (${test.info().project.name})`);
  expect(milliseconds).toBeLessThan(1000);
  // The series is blue: its pixels have to reach from near the top to near the bottom.
  const reach = await page.getByRole("application", { name: "Big" }).evaluate((plot) => {
    let [top, bottom] = [1, 0];
    for (const canvas of plot.querySelectorAll("canvas")) {
      if (canvas.width === 0) continue;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3]! < 100 || data[at + 2]! - data[at]! < 80) continue;
        const height = Math.floor(at / 4 / canvas.width) / canvas.height;
        top = Math.min(top, height);
        bottom = Math.max(bottom, height);
      }
    }
    return { top, bottom };
  });
  expect(reach.top).toBeLessThan(0.12);
  expect(reach.bottom).toBeGreaterThan(0.75);
});

test("draws 100,000 points in under a second", TIMED, async ({ page, browserName }) => {
  await page.goto(`${site.url}#big-scatter`);
  await page.waitForFunction(() => "draw" in window);

  const milliseconds = await page.evaluate(() => (window as unknown as { draw(): Promise<number> }).draw());

  console.log(`100,000 points drawn in ${milliseconds.toFixed(0)} ms (${browserName})`);
  expect(milliseconds).toBeLessThan(1000);
  // So many points cover most of the plot, which its labels and lines alone never do.
  const covered = await page.getByRole("application", { name: "Big" }).evaluate((plot) => {
    const shares = [...plot.querySelectorAll("canvas")].map((canvas) => {
      if (canvas.width === 0) return 0;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      return data.filter((value, at) => at % 4 === 3 && value === 255).length / (data.length / 4);
    });
    return Math.max(...shares);
  });
  expect(covered).toBeGreaterThan(0.5);
});

/** How many times a chart of one group of points, which are one fill, is painted after `change`. */
async function paintingsAfter(page: Page, change: () => Promise<void>): Promise<number> {
  const fills = () => page.evaluate(() => (window as unknown as { fills: number }).fills);
  const settle = () =>
    page.evaluate(async () => {
      for (let frame = 0; frame < 4; frame += 1) await new Promise(requestAnimationFrame);
    });
  await page.addInitScript(() => {
    const scope = Object.assign(window, { fills: 0 });
    const { fill } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fill = function (...args: unknown[]) {
      scope.fills += 1;
      fill.apply(this, args as Parameters<typeof fill>);
    };
  });
  await page.goto(`${site.url}#big-scatter`);
  await page.waitForFunction(() => "draw" in window);
  await page.evaluate(() => (window as unknown as { draw(): Promise<number> }).draw());
  await settle();
  const before = await fills();
  await change();
  await settle();
  return (await fills()) - before;
}

for (const [attribute, value] of [
  ["class", "dark"],
  ["style", "--nt-chart-line-width: 3px"],
  ["data-theme", "dark"],
  ["data-brand", "other"],
] as const) {
  test(`draws once when a product switches its tokens with ${attribute}`, async ({ page }) => {
    const paintings = await paintingsAfter(page, () =>
      page.evaluate(([name, text]) => document.documentElement.setAttribute(name, text), [attribute, value] as const),
    );

    expect(paintings).toBe(1);
  });
}

test("draws once when the person turns on forced colours", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit has no forced colours.");

  expect(await paintingsAfter(page, () => page.emulateMedia({ forcedColors: "active" }))).toBe(1);
});

test(
  "draws 10,000 cells in under a second and moves among them without stalling",
  TIMED,
  async ({ page, browserName }) => {
    await page.goto(`${site.url}#grid`);
    await page.waitForFunction(() => "draw" in window);

    const milliseconds = await page.evaluate(() => (window as unknown as { draw(): Promise<number> }).draw());
    const plot = page.getByRole("application", { name: "Big" });
    // Each step is timed from the key to the frame that shows it.
    const steps = await plot.evaluate(async (element) => {
      const times: number[] = [];
      for (let step = 0; step < 60; step += 1) {
        const start = performance.now();
        const key = step % 3 === 0 ? "ArrowDown" : "ArrowRight";
        element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
        times.push(performance.now() - start);
      }
      return times.sort((one, other) => one - other);
    });

    const [median, worst] = [steps[30]!, steps.at(-1)!];
    console.log(
      `10,000 cells drawn in ${milliseconds.toFixed(0)} ms; a step takes ${median.toFixed(0)} ms, ` +
        `${worst.toFixed(0)} ms at worst (${browserName})`,
    );
    await expect(page.getByTestId("chart-detail")).toBeVisible();
    expect(milliseconds).toBeLessThan(1000);
    expect(worst).toBeLessThanOrEqual(LONGEST_BLOCK_MS);
  },
);

for (const kind of ["line", "scatter"]) {
  test(`stays responsive with 5,000 points and 100 events a second, ${kind}`, TIMED, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium reports long tasks.");
    test.setTimeout((SECONDS + 30) * 1000);
    await page.goto(`${site.url}#live-${kind}`);
    await page.waitForFunction(() => "start" in window);
    await page.evaluate(() => {
      const long: number[] = [];
      Object.assign(window, { long });
      new PerformanceObserver((list) => long.push(...list.getEntries().map(({ duration }) => duration))).observe({
        type: "longtask",
      });
      return (window as unknown as { start(): Promise<unknown> }).start();
    });

    const picture = () =>
      page
        .locator("canvas")
        .evaluateAll((canvases) => canvases.map((canvas) => (canvas as HTMLCanvasElement).toDataURL()));
    const before = await picture();

    await page.waitForTimeout(SECONDS * 1000);

    const result = await page.evaluate(() => {
      const scope = window as unknown as { stop(): { events: number; mostRows: number }; long: number[] };
      return { ...scope.stop(), long: scope.long };
    });
    const longest = Math.max(0, ...result.long);
    console.log(
      `${kind}: ${result.events} events in ${SECONDS} s, ${result.mostRows} rows at most, ` +
        `${result.long.length} tasks over 50 ms, longest ${longest.toFixed(0)} ms`,
    );
    // It went on drawing what arrived.
    expect(await picture()).not.toEqual(before);
    expect(result.events).toBeGreaterThan(SECONDS * 90);
    expect(result.mostRows).toBeLessThanOrEqual(5000);
    expect(longest).toBeLessThanOrEqual(LONGEST_BLOCK_MS);
  });
}
