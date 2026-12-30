import { expect, test, type Locator, type Page } from "@playwright/test";
import { AxeFindings } from "../support/axe-findings";
import { StrictSite } from "../support/strict-site";
import { tabKeys } from "../support/keyboard";

let site: StrictSite;

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/popover-lab");
});

test.afterAll(async () => {
  await site.stop();
});

const violations: string[] = [];

test.beforeEach(async ({ page }) => {
  violations.length = 0;
  page.on("console", (message) => {
    if (message.type() === "error") violations.push(message.text());
  });
  page.on("pageerror", (error) => violations.push(error.message));
  await page.goto(site.url);
});

// The page is served under a strict policy: a refused style or script would be an error here.
test.afterEach(() => {
  expect(violations).toEqual([]);
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** The whole box of what is open sits inside the window. */
async function expectInTheWindow(page: Page, panel: Locator) {
  await expect(panel).toBeVisible();
  const window = page.viewportSize()!;
  // Retried: a resize is heard a frame after the window has changed.
  await expect(async () => {
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(window.width);
    expect(box.y + box.height).toBeLessThanOrEqual(window.height);
  }).toPass({ timeout: 2000 });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme}, with a menu, a panel and a tip open`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });

    await button(page, "Page actions").click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await AxeFindings.on(page)).toEqual([]);

    // Closed first: on a narrow screen the menu lies over the next button.
    await page.keyboard.press("Escape");
    await button(page, "Page filters").click();
    await expect(page.getByRole("dialog", { name: "Filter the list" })).toBeVisible();
    expect(await AxeFindings.on(page)).toEqual([]);

    await page.keyboard.press("Escape");
    await button(page, "Page save").hover();
    await expect(page.getByRole("tooltip")).toBeVisible();
    expect(await AxeFindings.on(page)).toEqual([]);
  });
}

test("drives the menu with the keyboard and gives the focus back", async ({ page }) => {
  const trigger = button(page, "Page actions");
  const item = (name: string) => page.getByRole("menuitem", { name });

  for (const key of ["Enter", "Space", "ArrowDown"]) {
    await trigger.press(key);
    await expect(item("Rename")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(trigger).toBeFocused();
  }

  await trigger.press("ArrowUp");
  await expect(item("Delete")).toBeFocused();
  await page.keyboard.press("a");
  await expect(item("Archive")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Chosen: Rename")).toBeVisible();
  await expect(trigger).toBeFocused();
});

test("follows a destination with a click and with Space", async ({ page }) => {
  await button(page, "Page actions").click();
  await page.getByRole("menuitem", { name: "Documentation" }).click();
  await expect(page).toHaveURL(/#docs$/);
  await expect(page.getByRole("menu")).toBeHidden();

  await page.goto(site.url);
  await button(page, "Page actions").press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/#docs$/);
});

test("leaves the menu with Tab, on to what follows its button", async ({ page, browserName }) => {
  await button(page, "Page actions").press("Enter");

  await page.keyboard.press(tabKeys(browserName).forward);

  await expect(page.getByRole("menu")).toBeHidden();
  await expect(button(page, "Page filters")).toBeFocused();
});

for (const name of ["Page actions", "Page filters"]) {
  test(`closes ${name} by pressing its button again, without opening it anew`, async ({ page }) => {
    const trigger = button(page, name);
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    await trigger.click();

    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  });

  test(`leaves the focus on the control whose press closed ${name}`, async ({ page }) => {
    await button(page, name).click();
    const before = page.getByRole("textbox", { name: "Before" });

    await before.click();

    await expect(button(page, name)).toHaveAttribute("aria-expanded", "false");
    await expect(before).toBeFocused();
  });
}

test("gives the panel the focus, and takes it back with Escape", async ({ page }) => {
  const trigger = button(page, "Page filters");
  await trigger.press("Enter");
  const panel = page.getByRole("dialog", { name: "Filter the list" });
  await expect(panel).toBeFocused();
  await panel.getByRole("textbox", { name: "Name" }).fill("ana");

  await page.keyboard.press("Escape");

  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("shows the tip to a resting mouse, which can move into it, until Escape", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no mouse");
  const tip = page.getByRole("tooltip");
  await button(page, "Page save").hover();
  await expect(tip).toBeVisible();

  const box = (await tip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await page.waitForTimeout(400); // longer than the delay that hides it
  await expect(tip).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
});

test("shows the tip to the keyboard's focus at once", async ({ page }) => {
  await button(page, "Page filters").press("Enter");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift");
  await button(page, "Page save").focus();

  await expect(page.getByRole("tooltip")).toBeVisible();
  await expect(button(page, "Page save")).toHaveAccessibleDescription(/Keeps your changes/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toBeHidden();
  await expect(button(page, "Page save")).toBeFocused();
});

test("shows no tip for a touch", async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "needs a touch screen");
  await button(page, "Page save").tap();
  await page.waitForTimeout(600); // longer than the delay that would show it

  await expect(page.getByRole("tooltip")).toBeHidden();
});

for (const { open, shown } of [
  { open: "Dialog actions", shown: "menu" },
  { open: "Dialog filters", shown: "panel" },
  { open: "Dialog save", shown: "tip" },
] as const) {
  test(`closes only its ${shown} with Escape inside a dialog`, async ({ page, browserName }) => {
    await button(page, "Open dialog").click();
    const dialog = page.getByRole("dialog", { name: "A dialog" });
    const opened = {
      menu: page.getByRole("menu"),
      panel: page.getByRole("dialog", { name: "Filter the list" }),
      tip: page.getByRole("tooltip"),
    }[shown];
    if (shown === "tip") {
      // Reached with the keyboard: Firefox shows no focus ring, so no tip, for a focus a script moves after a click.
      const tab = tabKeys(browserName);
      await button(page, open).focus();
      await page.keyboard.press(tab.back);
      await page.keyboard.press(tab.forward);
    } else {
      await button(page, open).press("Enter");
    }
    await expectInTheWindow(page, opened);

    await page.keyboard.press("Escape");

    await expect(opened).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(button(page, open)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}

for (const corner of ["top start", "top end", "bottom start", "bottom end"]) {
  test(`keeps a menu inside the window at the ${corner}`, async ({ page }) => {
    const trigger = button(page, `At ${corner}`);
    await trigger.click();
    const menu = page.getByRole("menu");
    await expectInTheWindow(page, menu);

    const from = (await trigger.boundingBox())!;
    const box = (await menu.boundingBox())!;
    if (corner.startsWith("top")) expect(box.y).toBeGreaterThanOrEqual(from.y + from.height);
    else expect(box.y + box.height).toBeLessThanOrEqual(from.y);
  });
}

test("follows its button when the page scrolls or the window shrinks", async ({ page }) => {
  const trigger = button(page, "Page actions");
  await trigger.click();
  const menu = page.getByRole("menu");
  const gap = async () => (await menu.boundingBox())!.y - (await trigger.boundingBox())!.y;
  const before = await gap();

  await page.evaluate(() => window.scrollBy(0, 40));
  await expect.poll(async () => Math.abs((await gap()) - before)).toBeLessThan(1);

  await page.setViewportSize({ width: 320, height: 500 });
  await expectInTheWindow(page, menu);
});

test("says it copied, and goes back", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  await button(page, "Copy the order id").click();

  await expect(button(page, "Copied")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Copied");
  if (browserName === "chromium") {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("ord-7");
  }
  await expect(button(page, "Copy the order id")).toHaveText("Copy");
});

test("says it could not copy without a clipboard", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.reload();

  await button(page, "Copy the order id").click();

  await expect(button(page, "Could not copy")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Could not copy");
});

test("keeps panels, items and focus marked under forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await button(page, "Page actions").press("Enter");
  const look = (node: Element) => {
    const { borderTopStyle, borderTopWidth, outlineStyle } = getComputedStyle(node);
    return { borderTopStyle, borderTopWidth, outlineStyle };
  };

  expect(await page.getByRole("menu").evaluate(look)).toMatchObject({
    borderTopStyle: "solid",
    borderTopWidth: "1px",
  });
  expect((await page.getByRole("menuitem", { name: "Rename" }).evaluate(look)).outlineStyle).toBe("solid");
  expect(await AxeFindings.on(page)).toEqual([]);
});

test("closes the panel when Tab leaves it, and leaves the focus where it went", async ({ page }) => {
  await button(page, "Page filters").press("Enter");
  const panel = page.getByRole("dialog", { name: "Filter the list" });
  await panel.getByRole("textbox", { name: "Name" }).focus();

  await page.keyboard.press("Tab");

  await expect(panel).toBeHidden();
  // Which control that is depends on the browser: Safari's Tab skips buttons.
  await expect(page.locator("main :focus")).toBeVisible();
  await expect(button(page, "Page filters")).not.toBeFocused();
});

test("describes a menu button with a tip that keeps out of the open menu's way", async ({ page }) => {
  const trigger = button(page, "Order actions");
  const tip = page.getByRole("tooltip");
  await expect(trigger).toHaveAccessibleDescription("What can be done with this order");
  await page.keyboard.press("Shift");
  await trigger.focus();
  await expect(tip).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
  await expect(tip).toBeHidden();
  await page.keyboard.press("Escape");

  await expect(page.getByRole("menu")).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(tip).toBeHidden();
});

test("shows no tip over the menu its control has open, however the mouse moves", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no mouse");
  const trigger = button(page, "Order actions");
  await trigger.click();
  const menu = page.getByRole("menu");
  // Away from the control and its menu, and back: only then does the pointer come over it anew.
  await page.mouse.move(5, 300);
  await trigger.hover();
  await page.waitForTimeout(600); // longer than the delay that would show it

  await expect(menu).toBeVisible();
  await expect(page.getByRole("tooltip")).toBeHidden();
});

test("lines panels up with their button's right edge when the text runs right to left", async ({ page }) => {
  await page.evaluate(() => (document.documentElement.dir = "rtl"));
  const trigger = button(page, "Page actions");
  await trigger.click();
  const menu = page.getByRole("menu");
  await expectInTheWindow(page, menu);

  const from = (await trigger.boundingBox())!;
  const box = (await menu.boundingBox())!;
  expect(Math.abs(box.x + box.width - (from.x + from.width))).toBeLessThan(1);
});

test("passes axe on a menu button with its tip, shown and then with the menu open", async ({ page }) => {
  const trigger = button(page, "Order actions");
  await page.keyboard.press("Shift");
  await trigger.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  expect(await AxeFindings.on(page)).toEqual([]);

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  expect(await AxeFindings.on(page)).toEqual([]);
});
