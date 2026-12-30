import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { AxeFindings } from "../support/axe-findings";
import { tabKeys } from "../support/keyboard";
import { StrictSite } from "../support/strict-site";
import { Playground } from "../support/playground";

/** Built for production and served with a strict content security policy: what a violation would break, shows. */
let site: StrictSite;
let refused: string[];

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/listing-lab");
});

test.afterAll(async () => {
  await site.stop();
});

test.beforeEach(async ({ page }) => {
  refused = [];
  page.on("console", (message) => {
    if (message.type() === "error") refused.push(message.text());
  });
  page.on("pageerror", (error) => refused.push(error.message));
});

test.afterEach(() => {
  expect(refused).toEqual([]);
});

const lamps = (page: Page) => page.getByRole("grid", { name: "Lamps" });
const dataRows = (grid: Locator) => grid.locator("tr[data-key]");
const requests = (page: Page) => page.evaluate(() => performance.getEntriesByName("listing:request").length);

async function open(page: Page): Promise<void> {
  await page.goto(site.url);
  await expect(lamps(page)).toBeVisible();
  await expect(page.getByRole("grid", { name: "History" })).toBeVisible();
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme}, with a row selected and focused`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    await dataRows(lamps(page)).first().click();
    await page.keyboard.press("ArrowDown");
    expect(await AxeFindings.on(page)).toEqual([]);
  });
}

test.describe("on a phone", () => {
  const { viewport, hasTouch } = devices["Pixel 7"];
  test.use({ viewport, hasTouch });

  test("passes axe, hides what it was told to and keeps the page from scrolling sideways", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("columnheader", { name: "In stock" })).toBeHidden();
    await expect(page.getByRole("columnheader", { name: "Lamp" }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await AxeFindings.on(page)).toEqual([]);
  });
});

test("scrolls a wide table inside its frame, never the page", async ({ page }) => {
  await open(page);
  await lamps(page).evaluate((table) => (table.style.minInlineSize = "120rem"));
  const frame = lamps(page).locator("..");
  expect(await frame.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("sorting and turning a page ask the server once, selecting a row not at all", async ({ page }) => {
  await open(page);
  const atFirst = await requests(page);
  expect(atFirst).toBe(2);

  await dataRows(lamps(page)).nth(2).click();
  await page.keyboard.press("ArrowDown");
  await expect(dataRows(lamps(page)).nth(3)).toHaveAttribute("aria-selected", "true");
  expect(await requests(page)).toBe(atFirst);

  await lamps(page).getByRole("button", { name: "Height (cm)" }).click();
  await expect(lamps(page).getByRole("columnheader", { name: "Height (cm)" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await expect.poll(() => requests(page)).toBe(atFirst + 1);

  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByText(/^13–24 of/)).toBeVisible();
  expect(await requests(page)).toBe(atFirst + 2);
});

test("is walked from end to end with the keyboard", async ({ page, browserName }) => {
  // Safari leaves links out of the Tab order unless Option is held.
  const tab = tabKeys(browserName).forward;
  // The whole path, the columns a phone hides included, in every engine.
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  const rows = dataRows(lamps(page));
  await lamps(page).getByRole("button", { name: "Height (cm)" }).focus();
  await page.keyboard.press("Tab");
  await expect(rows.first()).toBeFocused();
  await expect(rows.first()).toHaveAttribute("aria-selected", "false");

  await page.keyboard.press("End");
  await expect(rows.last()).toBeFocused();
  await expect(rows.last()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Opened /)).toBeVisible();

  // One stop for the rows: Tab goes on to the link inside the selected one.
  await page.keyboard.press(tab);
  await expect(rows.first().getByRole("link")).toBeFocused();

  await page.getByRole("button", { name: "Remove tall" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove vintage" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Search words" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: "Search words" })).toHaveCount(0);
});

test("keeps the focus on a page link that reaches the last page, and goes nowhere from it", async ({ page }) => {
  await open(page);
  const next = page.getByRole("link", { name: "Next" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^13–24 of/)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await expect(next).toBeFocused();
  const address = page.url();
  await page.keyboard.press("Enter");
  await next.click({ force: true });
  expect(page.url()).toBe(address);
});

test("gives the focus back to a row, and a disabled choice does nothing", async ({ page }) => {
  await open(page);
  const history = page.getByRole("grid", { name: "History" });
  await dataRows(history).nth(1).click();
  await page.getByRole("button", { name: "Close the entry" }).click();
  await expect(dataRows(history).nth(1)).toBeFocused();

  const cork = page.getByRole("button", { name: "Cork 0" });
  await expect(cork).toHaveAttribute("aria-disabled", "true");
  await cork.click({ force: true });
  await expect(cork).toHaveAttribute("aria-pressed", "false");

  const older = page.getByRole("button", { name: "Older" });
  await older.focus();
  await page.keyboard.press("Enter");
  await expect(history.getByRole("gridcell", { name: "9", exact: true })).toBeVisible();
  await expect(older).toBeFocused();
});

for (const [change, fate, focused] of [
  ["regroup", "follows its row to another group", "Three"],
  ["drop", "goes to the tab stop when its row leaves", "Two"],
] as const) {
  test(`the focus ${fate}, selecting nothing`, async ({ page }) => {
    await open(page);
    const rows = page.getByRole("grid", { name: "Changing rows" });
    await rows.getByRole("row", { name: "Three" }).focus();
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("lab:rows", { detail })), change);
    await expect(rows.getByRole("row", { name: focused })).toBeFocused();
    expect(await page.evaluate(() => performance.getEntriesByName("lab:selected").length)).toBe(0);
  });
}

test("never hides the row in use under the header that stays", async ({ page }) => {
  await open(page);
  const rows = dataRows(lamps(page));
  // The cells stay at the top; their `thead` scrolls away with the rows.
  const header = lamps(page).locator("thead th").first();
  const isClear = async (row: Locator) => {
    const [head, box] = await Promise.all([header.boundingBox(), row.boundingBox()]);
    return box!.y >= head!.y + head!.height - 1;
  };
  await rows.first().focus();
  await page.keyboard.press("End");
  await expect(rows.last()).toBeInViewport();
  for (let index = (await rows.count()) - 2; index >= 0; index -= 1) {
    await page.keyboard.press("ArrowUp");
    await expect(rows.nth(index)).toBeFocused();
    expect(await isClear(rows.nth(index))).toBe(true);
  }
});

test("shows the selected row and the focus in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page);
  const rows = dataRows(lamps(page));
  await rows.nth(1).click();
  await page.keyboard.press("ArrowDown");
  const groundOf = (row: Locator) =>
    row
      .locator("td")
      .first()
      .evaluate((cell) => getComputedStyle(cell).backgroundColor);
  expect(await groundOf(rows.nth(2))).not.toBe(await groundOf(rows.nth(3)));
  const outline = await rows.nth(2).evaluate((row) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(row);
    return `${outlineStyle} ${outlineWidth}`;
  });
  expect(outline).toBe("solid 2px");
  const chosen = page.getByRole("button", { name: /^All finishes/ });
  expect(await chosen.evaluate((button) => getComputedStyle(button, "::before").backgroundColor)).not.toBe(
    "rgba(0, 0, 0, 0)",
  );
});

test.describe("with no rows", () => {
  const { viewport, hasTouch } = devices["Pixel 7"];
  test.use({ viewport, hasTouch });

  for (const [role, name] of [
    ["table", "No parts"],
    ["grid", "No parts to choose"],
  ] as const) {
    test(`keeps what a ${role} says instead in sight, however far its columns are scrolled`, async ({ page }) => {
      await open(page);
      const table = page.getByRole(role, { name, exact: true });
      const frame = table.locator("..");
      const message = table.getByText("No parts found");
      const isWithinFrame = async () => {
        const [outer, inner] = await Promise.all([frame.boundingBox(), message.boundingBox()]);
        return inner!.x >= outer!.x && inner!.x + inner!.width <= outer!.x + outer!.width;
      };
      await table.evaluate((element) => (element.style.minInlineSize = "120rem"));
      await frame.scrollIntoViewIfNeeded();
      expect(await frame.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
      expect(await isWithinFrame()).toBe(true);

      await frame.evaluate((element) => (element.scrollLeft = element.scrollWidth));
      expect(await isWithinFrame()).toBe(true);
    });
  }
});

test("says inside the playground's table that a page past the last has no lamp", async ({ page }) => {
  await Playground.open(page, "/#page-9");
  await page.getByRole("button", { name: "Listing screen" }).click();
  await expect(lamps(page).getByRole("gridcell")).toHaveText("No lamps");
});

test("opens in the playground from its button", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Listing screen" }).click();
  await expect(lamps(page)).toBeVisible();
});

test.describe("checking rows", () => {
  const bar = (page: Page) => page.getByRole("group", { name: "Selected rows" });
  const boxOf = (page: Page, lamp: string) => page.getByRole("checkbox", { name: `Select ${lamp}` });
  const all = (page: Page) => page.getByRole("checkbox", { name: "Select all rows on this page" });
  const isMixed = (box: Locator) => box.evaluate((input: HTMLInputElement) => input.indeterminate);

  test("checks the focused row with Space, once however long it is held, and selects it with Enter", async ({
    page,
  }) => {
    await open(page);
    const row = dataRows(lamps(page)).first();
    const box = row.getByRole("checkbox");
    await row.focus();

    await page.keyboard.down(" ");
    await page.keyboard.down(" ");
    await page.keyboard.down(" ");
    await page.keyboard.up(" ");
    await expect(box).toBeChecked();
    await expect(row).toHaveAttribute("aria-selected", "false");
    await expect(bar(page).getByRole("status")).toHaveText("1 selected");

    await page.keyboard.press("Enter");
    await expect(page.getByText(/^Opened /)).toBeVisible();
    await page.keyboard.press(" ");
    await expect(box).not.toBeChecked();

    const entry = dataRows(page.getByRole("grid", { name: "History" })).first();
    await entry.focus();
    await page.keyboard.press(" ");
    await expect(entry).toHaveAttribute("aria-selected", "true");
  });

  test("leaves a disabled row unchecked, and Space there does not scroll the page", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    await open(page);
    const row = dataRows(lamps(page)).filter({ has: boxOf(page, "Jade 3") });
    await expect(boxOf(page, "Jade 3")).toBeDisabled();
    // WebKit brings what takes the focus into view a moment later: it has to be there before the place is noted.
    await row.scrollIntoViewIfNeeded();
    await row.focus();
    await expect(row).toBeInViewport({ ratio: 0.9 });
    const scrolled = () =>
      page.evaluate(() => [window.scrollY, document.querySelector("table")!.parentElement!.scrollTop]);
    const before = await scrolled();

    await page.keyboard.press(" ");

    await expect(boxOf(page, "Jade 3")).not.toBeChecked();
    await expect(bar(page).getByRole("status")).toHaveText("0 selected");
    expect(await scrolled()).toEqual(before);
  });

  test("gives each box a place of its own to press, as tall as a finger needs on a phone", async ({
    page,
    isMobile,
  }) => {
    await open(page);
    const areas = await dataRows(lamps(page)).evaluateAll((rows) =>
      rows.map((row) => {
        const { top, bottom } = row.querySelector("label")!.getBoundingClientRect();
        return { top, bottom };
      }),
    );
    expect(Math.min(...areas.map(({ top, bottom }) => bottom - top))).toBeGreaterThanOrEqual(isMobile ? 43 : 24);
    areas.slice(1).forEach(({ top }, index) => expect(top).toBeGreaterThanOrEqual(areas[index]!.bottom - 0.01));
  });

  test("centres each box in its row", async ({ page }) => {
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await open(page);
      const offsets = await dataRows(lamps(page)).evaluateAll((rows) =>
        rows.map((row) => {
          const [line, box] = [row, row.querySelector("input")!].map((element) => element.getBoundingClientRect());
          return Math.abs(box!.top + box!.height / 2 - (line!.top + line!.height / 2));
        }),
      );
      expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
    }
  });

  test("checks by a click beside the box without selecting the row, and moves nothing", async ({ page }) => {
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await open(page);
      const row = dataRows(lamps(page)).first();
      const cell = row.locator("td").first();
      const before = await lamps(page).boundingBox();
      const size = (await cell.boundingBox())!;
      expect(size.width).toBeGreaterThanOrEqual(24);
      expect(size.width).toBeLessThanOrEqual(48);

      await cell.click({ position: { x: 3, y: 3 } });

      await expect(row.getByRole("checkbox")).toBeChecked();
      await expect(row).toHaveAttribute("aria-selected", "false");
      await expect(bar(page).getByRole("button", { name: "Reserve" })).toBeVisible();
      expect(await lamps(page).boundingBox()).toEqual(before);
    }
  });

  test("checks the page from the header, keeping what other pages have checked", async ({ page }) => {
    await open(page);
    const first = dataRows(lamps(page)).first().getByRole("checkbox");
    await first.check();
    await expect(all(page)).not.toBeChecked();
    expect(await isMixed(all(page))).toBe(true);

    await all(page).click();
    await expect(all(page)).toBeChecked();
    expect(await isMixed(all(page))).toBe(false);
    const onPage = await lamps(page).locator("tr[data-checked]").count();
    await expect(bar(page).getByRole("status")).toHaveText(`${onPage} selected`);

    await page.getByRole("link", { name: "Next" }).click();
    await expect(page.getByText(/^13–24 of/)).toBeVisible();
    await expect(all(page)).not.toBeChecked();
    expect(await isMixed(all(page))).toBe(false);
    await dataRows(lamps(page)).first().getByRole("checkbox").check();
    await expect(bar(page).getByRole("status")).toHaveText(`${onPage + 1} selected`);

    await page.getByRole("link", { name: "Previous" }).click();
    await expect(page.getByText(/^1–12 of/)).toBeVisible();
    await expect(all(page)).toBeChecked();
    await all(page).click();
    await expect(bar(page).getByRole("status")).toHaveText("1 selected");
  });

  for (const action of ["Clear selection", "Reserve"]) {
    test(`hands the focus of ${action} to the bar once nothing is checked`, async ({ page }) => {
      await open(page);
      await dataRows(lamps(page)).first().getByRole("checkbox").check();
      await bar(page).getByRole("button", { name: action }).focus();

      await page.keyboard.press("Enter");

      await expect(bar(page).getByRole("status")).toHaveText("0 selected");
      await expect(bar(page)).toBeFocused();
      await expect(bar(page).getByRole("button")).toHaveCount(0);
    });
  }

  for (const scheme of ["light", "dark"] as const) {
    for (const forcedColors of ["none", "active"] as const) {
      test(`passes axe in ${scheme} with forced colours ${forcedColors}, rows checked and selected`, async ({
        page,
        browserName,
      }) => {
        test.skip(forcedColors === "active" && browserName === "webkit", "WebKit has no forced colours mode");
        test.skip(
          forcedColors === "active" && browserName === "firefox",
          "Playwright's Firefox paints the system's highlight below 4.5:1 under a selected row",
        );
        await page.emulateMedia({ colorScheme: scheme, forcedColors });
        await open(page);
        const rows = dataRows(lamps(page));
        await rows.nth(0).getByRole("checkbox").check();
        await rows.nth(1).getByRole("checkbox").check();
        await rows.nth(1).locator("th").click();
        await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
        const groundOf = (index: number) =>
          rows
            .nth(index)
            .locator("th")
            .evaluate((cell) => getComputedStyle(cell.parentElement!).backgroundColor);

        if (forcedColors === "none") expect(await groundOf(0)).not.toBe(await groundOf(1));
        expect(await AxeFindings.on(page)).toEqual([]);
      });
    }

    test(`shows a double arrow on an unsorted header at 4.5:1 or more in ${scheme}, and sorting moves nothing`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      const header = lamps(page).getByRole("columnheader", { name: "Height (cm)" });
      const arrow = header.locator("[aria-hidden]");
      const drawn = () => arrow.evaluate((element) => getComputedStyle(element, "::after").content);
      expect(await drawn()).toBe('"⇅"');
      const contrast = await arrow.evaluate((element) => {
        const luminance = (colour: string) => {
          const [r, g, b] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((channel) => {
            const value = Number(channel) / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const ink = luminance(getComputedStyle(element, "::after").color);
        const ground = luminance(getComputedStyle(element.closest("th")!).backgroundColor);
        return (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      const before = await arrow.boundingBox();

      await header.getByRole("button").click();

      await expect(header).toHaveAttribute("aria-sort", "ascending");
      expect(await drawn()).toBe('"↑"');
      expect((await arrow.boundingBox())!.width).toBe(before!.width);
    });
  }

  test("keeps the double arrow and a checked box of the selected row in forced colours", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "WebKit has no forced colours mode");
    await page.emulateMedia({ forcedColors: "active" });
    await open(page);
    const arrow = lamps(page).getByRole("columnheader", { name: "Height (cm)" }).locator("[aria-hidden]");
    const colours = await arrow.evaluate((element) => [
      getComputedStyle(element, "::after").content,
      getComputedStyle(element, "::after").color,
      getComputedStyle(element.closest("th")!).backgroundColor,
    ]);
    expect(colours[0]).toBe('"⇅"');
    expect(colours[1]).not.toBe(colours[2]);

    const row = dataRows(lamps(page)).first();
    await row.getByRole("checkbox").check();
    await row.locator("th").click();
    const adjust = await row.getByRole("checkbox").evaluate((box) => getComputedStyle(box).forcedColorAdjust);
    expect(adjust).toBe("auto");
  });
});
