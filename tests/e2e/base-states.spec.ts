import { expect, test, type Locator, type Page } from "@playwright/test";
import { AxeFindings } from "../support/axe-findings";
import { Playground } from "../support/playground";

/** Where an element is, how big, and where its words start: what a change of state must not move. */
class Placed {
  static of(element: Locator): Promise<{ x: number; width: number; height: number; content: number }> {
    return element.evaluate((node) => {
      const { x, width, height } = node.getBoundingClientRect();
      const { borderLeftWidth, paddingLeft } = getComputedStyle(node);
      const text = [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE);
      if (text === undefined)
        return { x, width, height, content: parseFloat(borderLeftWidth) + parseFloat(paddingLeft) };
      const range = document.createRange();
      range.selectNodeContents(text);
      return { x, width, height, content: range.getBoundingClientRect().left - x };
    });
  }
}

/** What the browser computes for an element of the playground. */
class Computed {
  static of(element: Locator, property: string): Promise<string> {
    return element.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);
  }

  /** The WCAG contrast between two `rgb()` colours as the browser gives them. */
  static contrast(one: string, other: string): number {
    const [low = 0, high = 0] = [Computed.luminance(one), Computed.luminance(other)].sort((a, b) => a - b);
    return (high + 0.05) / (low + 0.05);
  }

  private static luminance(rgb: string): number {
    const [r = 0, g = 0, b = 0] = (rgb.match(/[\d.]+/g) ?? []).map((channel) => {
      const value = Number(channel) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
}

/** The buttons of the playground, by their whole name. */
class Buttons {
  static named(page: Page, name: string): Locator {
    return page.getByRole("button", { name, exact: true });
  }
}

test("keeps a button where it is, and its words, when it is pressed in", async ({ page }) => {
  await Playground.open(page);
  const [list, cards] = [Buttons.named(page, "As list"), Buttons.named(page, "As cards")];
  await cards.scrollIntoViewIfNeeded();
  const before = [await Placed.of(list), await Placed.of(cards)];

  await cards.click();
  await expect(cards).toHaveAttribute("aria-pressed", "true");

  expect([await Placed.of(list), await Placed.of(cards)]).toEqual(before);
  await expect(cards).toHaveCSS("border-top-width", "2px");
  await expect(list).toHaveCSS("border-top-width", "1px");
});

test("keeps the height of a pressed button whose words take two lines", async ({ page }) => {
  await Playground.open(page);
  const cards = Buttons.named(page, "As cards");
  await cards.scrollIntoViewIfNeeded();
  await cards.evaluate((node) => {
    node.style.inlineSize = "4.5rem";
  });
  const before = await Placed.of(cards);
  expect(before.height).toBeGreaterThan(36);

  await cards.click();
  await expect(cards).toHaveAttribute("aria-pressed", "true");

  expect(await Placed.of(cards)).toEqual(before);
});

test("draws a link that looks like a button as tall as a button", async ({ page }) => {
  await Playground.open(page);
  const link = page.getByRole("link", { name: "Secondary link", exact: true });

  const { height } = await Placed.of(Buttons.named(page, "Secondary"));

  expect((await Placed.of(link)).height).toBe(height);
});

test("shows a ring on a busy button without moving its words or its neighbours", async ({ page }) => {
  await Playground.open(page);
  const [send, hold] = [Buttons.named(page, "Send order"), Buttons.named(page, "Hold it busy")];
  await hold.scrollIntoViewIfNeeded();
  const before = [await Placed.of(send), await Placed.of(hold)];

  await hold.click();
  await expect(send).toHaveAttribute("aria-disabled", "true");

  expect([await Placed.of(send), await Placed.of(hold)]).toEqual(before);
  const ring = await send.evaluate((node) => {
    const { content, animationName } = getComputedStyle(node, "::before");
    return { content, animationName };
  });
  expect(ring.content).toBe('""');
  expect(ring.animationName).not.toBe("none");
});

test("leaves the ring still for a person who asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await Playground.open(page);
  const busy = Buttons.named(page, "Secondary busy");

  expect(await busy.evaluate((node) => getComputedStyle(node, "::before").animationName)).toBe("none");
});

test("counts a press on the very top edge of a button, which moves down under it", async ({ page }) => {
  await Playground.open(page);
  const cards = Buttons.named(page, "As cards");
  await cards.scrollIntoViewIfNeeded();
  const box = (await cards.boundingBox())!;

  await page.mouse.move(box.x + box.width / 2, box.y + 0.5);
  await page.mouse.down();
  await page.mouse.up();

  await expect(cards).toHaveAttribute("aria-pressed", "true");
});

test("keeps a field as tall, and its text in place, when it turns out wrong", async ({ page }) => {
  await Playground.open(page);
  const form = page.getByRole("form", { name: "Booking" });
  const field = form.getByRole("textbox", { name: "Guest" });
  const book = form.getByRole("button", { name: "Book", exact: true });
  await field.scrollIntoViewIfNeeded();
  const before = await Placed.of(field);

  await book.click();
  await expect(field).toHaveAttribute("aria-invalid", "true");

  expect(await Placed.of(field)).toEqual(before);
  await expect(field).toHaveCSS("border-top-width", "2px");
});

test("draws the checked rows' bar as tall with none checked as with some", async ({ page }) => {
  await Playground.open(page);
  await Buttons.named(page, "Listing screen").click();
  const bar = page.getByRole("group", { name: "Selected rows" });
  await expect(bar).toBeVisible();
  const box = page.getByRole("checkbox", { name: "Select all rows on this page" });
  await expect(box).toBeEnabled();
  // Every width where the count could be what sends the actions to a second line.
  const heights = () =>
    bar.evaluate((node) =>
      Array.from({ length: 60 }, (_, step) => {
        node.style.maxInlineSize = `${280 + 2 * step}px`;
        return node.getBoundingClientRect().height;
      }),
    );
  const [before, ground] = [await heights(), await Computed.of(bar, "background-color")];

  await box.check();
  await expect(bar.getByRole("status")).not.toHaveText("0 selected");

  expect(await heights()).toEqual(before);
  expect(await Computed.of(bar, "background-color")).not.toBe(ground);
});

test("shows the item of a menu under the pointer in the dark theme", async ({ page, isMobile }) => {
  test.skip(isMobile, "A finger has no pointer to rest.");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await Playground.open(page);
  await Buttons.named(page, "Actions").click();
  const item = page.getByRole("menuitem", { name: "Rename" });
  const menu = page.getByRole("menu", { name: "Actions" });

  await item.hover();

  expect(
    Computed.contrast(await Computed.of(item, "background-color"), await Computed.of(menu, "background-color")),
  ).toBeGreaterThanOrEqual(1.1);
});

test("answers the pointer on a field with an ink line, but not on a wrong one", async ({ page, isMobile }) => {
  test.skip(isMobile, "A finger has no pointer to rest.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await Playground.open(page);
  const form = page.getByRole("form", { name: "Booking" });
  const field = form.getByRole("textbox", { name: "Guest" });
  await field.scrollIntoViewIfNeeded();
  const idle = await Computed.of(field, "border-top-color");

  await field.hover();
  expect(await Computed.of(field, "border-top-color")).not.toBe(idle);

  await form.getByRole("button", { name: "Book", exact: true }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  const wrong = await Computed.of(field, "border-top-color");
  await page.mouse.move(0, 0);
  await field.hover();
  expect(await Computed.of(field, "border-top-color")).toBe(wrong);
});

test("keeps the quiet, pressed and busy buttons told apart in forced colours", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit has no forced colours mode: it keeps the colours it is given");
  await page.emulateMedia({ forcedColors: "active" });
  await Playground.open(page);

  await expect(Buttons.named(page, "Discard")).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await expect(Buttons.named(page, "As list")).toHaveCSS("border-top-width", "2px");
  const ring = await Buttons.named(page, "Quiet busy").evaluate((node) => {
    const { borderTopColor, borderRightColor } = getComputedStyle(node, "::before");
    return { line: borderTopColor, gap: borderRightColor };
  });
  expect(ring.gap).not.toBe(ring.line);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme} with a button pressed in and another busy`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await Playground.open(page);
    await Buttons.named(page, "Hold it busy").click();
    await expect(Buttons.named(page, "Send order")).toHaveAttribute("aria-disabled", "true");

    expect(await AxeFindings.on(page)).toEqual([]);
  });
}
