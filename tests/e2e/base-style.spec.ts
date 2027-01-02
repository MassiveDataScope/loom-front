import { expect, test, type Locator, type Page } from "@playwright/test";
import { tabKeys } from "../support/keyboard";
import { Playground } from "../support/playground";

const BRAND = "rgb(255, 68, 30)";
/** Whatever its other channels: forced colours give a transparent ground those of the system's. */
const TRANSPARENT = /^rgba\(.*, 0\)$/;

/** What a computed style says of an element of the playground. */
class Look {
  static mark(element: Locator): Promise<string> {
    return element.evaluate((node) => {
      const mark = getComputedStyle(node, "::before");
      return mark.content === "none" ? "unmarked" : mark.backgroundColor;
    });
  }

  static outline(element: Locator): Promise<string> {
    return element.evaluate((node) => {
      const { outlineStyle, outlineColor } = getComputedStyle(node);
      return `${outlineStyle} ${outlineColor}`;
    });
  }

  static boxes(elements: Locator): Promise<{ x: number; width: number }[]> {
    return elements.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, width } = node.getBoundingClientRect();
        return { x, width };
      }),
    );
  }
}

/** The playground's grid with its whole result loaded. */
class LoadedGrid {
  private constructor(private readonly page: Page) {}

  static async open(page: Page): Promise<LoadedGrid> {
    await Playground.open(page);
    await page.getByRole("button", { name: "Load 100k × 200" }).click();
    await expect(page.getByRole("grid")).toHaveAttribute("aria-rowcount", "100001");
    return new LoadedGrid(page);
  }

  cell(row: number, column: number): Locator {
    return this.page.locator(`[role="gridcell"][data-row="${row}"][data-column="${column}"]`);
  }

  /** The row's number, in the grid's margin. */
  margin(row: number): Locator {
    return this.page.locator(`[role="row"][aria-rowindex="${row + 2}"] > [aria-hidden="true"]`);
  }
}

test("marks the chosen tab alone with a dot, and choosing another moves no tab", async ({ page }) => {
  await Playground.open(page);
  const tabs = page.getByRole("tab");
  const before = await Look.boxes(tabs);
  expect(await Look.mark(tabs.nth(0))).toBe(BRAND);
  expect(await Look.mark(tabs.nth(1))).toMatch(TRANSPARENT);

  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  expect(await Look.mark(tabs.nth(0))).toMatch(TRANSPARENT);
  expect(await Look.mark(tabs.nth(1))).toBe(BRAND);
  expect(await Look.boxes(tabs)).toEqual(before);
});

test("outlines the cell in use, whether a click or an arrow key got there", async ({ page }) => {
  const grid = await LoadedGrid.open(page);
  await grid.cell(2, 1).click();
  await expect(grid.cell(2, 1)).toBeFocused();
  expect(await Look.outline(grid.cell(2, 1))).toBe(`solid ${BRAND}`);

  await page.keyboard.press("ArrowDown");
  await expect(grid.cell(3, 1)).toBeFocused();
  expect(await Look.outline(grid.cell(3, 1))).toBe(`solid ${BRAND}`);
  expect(await Look.outline(grid.cell(2, 1))).toMatch(/^none/);
});

test("marks the row in use in its margin, and only that row", async ({ page }) => {
  const grid = await LoadedGrid.open(page);
  await grid.cell(2, 1).click();
  expect(await Look.mark(grid.margin(2))).toBe(BRAND);
  expect(await Look.mark(grid.margin(3))).toBe("unmarked");
});

test("shows the whole number of the last row beside its mark", async ({ page }) => {
  const grid = await LoadedGrid.open(page);
  await grid.cell(0, 0).click();
  await page.keyboard.press("ControlOrMeta+End");
  const margin = grid.margin(99_999);
  await expect(margin).toHaveText("100000");
  const { mark, text, start } = await margin.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const style = getComputedStyle(node);
    return {
      mark: parseFloat(getComputedStyle(node, "::before").inlineSize),
      text: range.getBoundingClientRect().left,
      start: node.getBoundingClientRect().left + parseFloat(style.paddingInlineStart),
    };
  });
  expect(text).toBeGreaterThanOrEqual(start + mark);
});

test("keeps the frozen column's header opaque over the headers that scroll under it", async ({ page }) => {
  const grid = await LoadedGrid.open(page);
  // The header of the column in use has a ground of its own: take the place elsewhere.
  await grid.cell(2, 1).click();
  await page.getByRole("grid").evaluate((element) => element.scrollTo(400, 0));
  const frozen = page.getByRole("columnheader").first();
  await expect(frozen).toContainText("id");
  expect(await frozen.evaluate((node) => getComputedStyle(node).backgroundColor)).not.toMatch(TRANSPARENT);
});

test("scrolls sideways inside the grid only, never the page", async ({ page }) => {
  await LoadedGrid.open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("keeps the marks of place and true apart from the ground under forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  const grid = await LoadedGrid.open(page);
  await grid.cell(2, 1).click();
  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const marks = {
    tab: await Look.mark(page.getByRole("tab", { selected: true })),
    row: await Look.mark(grid.margin(2)),
    status: await Look.mark(page.getByRole("status", { name: "Failed status" })),
    progress: await page
      .getByRole("progressbar")
      .locator("> *")
      .evaluate((node) => getComputedStyle(node).backgroundColor),
  };
  for (const [name, colour] of Object.entries(marks)) {
    expect(colour, name).not.toMatch(TRANSPARENT);
    expect(colour, name).not.toBe("unmarked");
    expect(colour, name).not.toBe(ground);
  }
  expect(await Look.mark(page.getByRole("tab", { selected: false }).first())).toMatch(TRANSPARENT);
  expect(await Look.outline(grid.cell(2, 1))).toMatch(/^solid/);
});

for (const { kind, column, row, whole } of [
  { kind: "text", column: 1, row: 11, whole: "long ".repeat(80) },
  { kind: "number", column: 0, row: 11, whole: "9007199254741004" },
]) {
  test(`cuts a ${kind} too wide for its cell at its end, and its detail shows it whole`, async ({ page }) => {
    const grid = await LoadedGrid.open(page);
    await page.getByRole("columnheader").nth(column).focus();
    for (let step = 0; step < 5; step++) await page.keyboard.press("Shift+ArrowLeft");
    const cell = grid.cell(row, column);
    const seen = await cell.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const style = getComputedStyle(node);
      return {
        isBlock: style.display === "block",
        overflow: style.textOverflow,
        isCut: node.scrollWidth > node.clientWidth,
        startsAt: range.getBoundingClientRect().left - node.getBoundingClientRect().left,
        padding: parseFloat(style.paddingInlineStart),
      };
    });
    expect(seen).toMatchObject({ isBlock: true, overflow: "ellipsis", isCut: true });
    expect(seen.startsAt).toBeGreaterThanOrEqual(seen.padding - 1);

    await cell.dblclick();
    expect(await page.getByRole("dialog").locator("pre").textContent()).toBe(whole);
  });
}

test("recolours every mark of place when a product changes its brand alone", async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const grid = await LoadedGrid.open(page);
  const marks = async () => {
    await grid.cell(2, 1).click();
    const [tab, row, cell] = [
      await Look.mark(page.getByRole("tab", { selected: true })),
      await Look.mark(grid.margin(2)),
      await Look.outline(grid.cell(2, 1)),
    ];
    const progress = await page
      .getByRole("progressbar")
      .locator("> *")
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    // Left and come back to with the keyboard: Firefox rings no focus that a script moves after a click.
    const keys = tabKeys(browserName);
    await page.getByRole("tab", { selected: true }).focus();
    await page.keyboard.press(keys.forward);
    await page.keyboard.press(keys.back);
    await expect(page.getByRole("tab", { selected: true })).toBeFocused();
    return { tab, row, cell, progress, focus: await Look.outline(page.getByRole("tab", { selected: true })) };
  };
  const inBrand = (colour: string) => ({
    tab: colour,
    row: colour,
    cell: `solid ${colour}`,
    progress: colour,
    focus: `solid ${colour}`,
  });
  expect(await marks()).toEqual(inBrand(BRAND));
  await page.getByRole("button", { name: "Invented" }).click();
  expect(await marks()).toEqual(inBrand("rgb(77, 124, 15)"));
});

test("downloads a font only for the brand that asks for one", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fonts.push(request.url());
  });
  await Playground.open(page);
  await page.evaluate(() => document.fonts.ready);
  expect(fonts).toEqual([]);
  await page.getByRole("button", { name: "MassiveData" }).click();
  await expect.poll(() => fonts.length).toBeGreaterThan(0);
  expect(fonts.every((url) => url.includes("dinish-expanded"))).toBe(true);
});

test("moves between tabs the way the arrow points, right to left too", async ({ page }) => {
  await Playground.open(page);
  const focusedAfter = async (key: string) => {
    await page.keyboard.press(key);
    return page.evaluate(() => document.activeElement?.textContent);
  };
  await page.getByRole("tab", { name: "Data" }).focus();
  expect(await focusedAfter("ArrowRight")).toBe("Distribution");

  await page.evaluate(() => (document.documentElement.dir = "rtl"));
  expect(await focusedAfter("ArrowRight")).toBe("Data");
  expect(await focusedAfter("ArrowLeft")).toBe("Distribution");
});
