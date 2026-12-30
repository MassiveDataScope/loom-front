import { expect, test } from "@playwright/test";
import { StrictSite } from "../support/strict-site";

/** Escape in a `Dialog`, in a browser: only one has the close watcher that a second Escape in a row gets past. */
let site: StrictSite;

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/dialog-lab");
});

test.afterAll(async () => {
  await site.stop();
});

test.beforeEach(async ({ page }) => {
  await page.goto(site.url);
});

test("stays open through Escapes in a row when the host refuses, asking once for each", async ({ page }) => {
  await page.getByRole("button", { name: "Open stubborn" }).click();
  const dialog = page.getByRole("dialog", { name: "Stubborn" });

  // Chromium lets a page refuse a close request only so many times in a row: after that, the dialog just closes.
  for (let presses = 1; presses <= 4; presses++) {
    await page.keyboard.press("Escape");
    await expect(dialog.getByText(`Asked to close: ${presses}`)).toBeVisible();
  }
});

test("leaves a popover open inside it its own Escape", async ({ page }) => {
  await page.getByRole("button", { name: "Open with help" }).click();
  const dialog = page.getByRole("dialog", { name: "Helped" });
  await dialog.getByRole("button", { name: "Help" }).click();
  await expect(page.getByText("What this is for")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByText("What this is for")).toBeHidden();
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("closes nested dialogs one Escape at a time, the inner one first", async ({ page }) => {
  await page.getByRole("button", { name: "Open outer" }).click();
  await page.getByRole("button", { name: "Open inner" }).click();
  const outer = page.getByRole("dialog", { name: "Outer" });
  const inner = page.getByRole("dialog", { name: "Inner" });
  await expect(inner).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(inner).toBeHidden();
  await expect(outer).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(outer).toBeHidden();
});

test("is not given back to the browser by a manual popover, which no Escape closes", async ({ page }) => {
  await page.getByRole("button", { name: "Open with note" }).click();
  const dialog = page.getByRole("dialog", { name: "Noted" });
  await dialog.getByRole("button", { name: "Show note" }).click();
  await expect(page.getByText("A note that stays")).toBeVisible();

  for (let presses = 1; presses <= 4; presses++) {
    await page.keyboard.press("Escape");
    await expect(dialog.getByText(`Asked to close: ${presses}`)).toBeVisible();
  }
});

test("lets a search field with text be emptied by Escape before it closes", async ({ page, browserName }) => {
  // Safari empties it on the key itself; Playwright's WebKit sends an Escape that WebKit's search field does not know.
  test.skip(
    browserName === "webkit",
    "Playwright's WebKit does not empty a search field on Escape, in a dialog or out",
  );
  await page.getByRole("button", { name: "Open search" }).click();
  const dialog = page.getByRole("dialog", { name: "Searching" });
  const find = dialog.getByRole("searchbox", { name: "Find" });
  await find.fill("abc");

  await page.keyboard.press("Escape");
  await expect(find).toHaveValue("");
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("leaves the outer dialog open when Escape closes a popover in a portalled inner one", async ({ page }) => {
  await page.getByRole("button", { name: "Open base" }).click();
  await page.getByRole("button", { name: "Open portalled" }).click();
  // By its heading: the inner dialog makes the outer one inert, out of reach of a role.
  const outer = page.getByText("Base", { exact: true });
  const inner = page.getByRole("dialog", { name: "Portalled" });
  await inner.getByRole("button", { name: "Tips" }).click();
  await expect(page.getByText("Tips for this")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByText("Tips for this")).toBeHidden();
  await expect(inner).toBeVisible();
  await expect(outer).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(inner).toBeHidden();
  await expect(outer).toBeVisible();
});
