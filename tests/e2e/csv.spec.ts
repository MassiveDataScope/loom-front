import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { AxeFindings } from "../support/axe-findings";
import { StrictSite } from "../support/strict-site";

/** Built for production and served with a strict content security policy: what a violation would break, shows. */
let site: StrictSite;
let refused: string[];

test.beforeAll(async () => {
  site = await StrictSite.start("tests/e2e/csv-lab");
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
  await page.goto(site.url);
});

test.afterEach(() => {
  expect(refused).toEqual([]);
});

class Saved {
  /** The file the button saves: its name and its text, byte order mark included. */
  static async from(page: Page): Promise<{ name: string; text: string }> {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
  }
}

const FILE = [
  `\uFEFFpart,"'=note",stock,price`,
  `"Axle, long","'=SUM(A1:A9)",-5,1234.50`,
  `"Bolt ""M8""","",9223372036854775807,-0.10`,
  "Cam,,,",
  "",
].join("\r\n");

for (const answer of ["Whole answer", "Cut short"]) {
  test(`saves the file, byte by byte, of a ${answer.toLowerCase()}`, async ({ page }) => {
    await page.getByRole("button", { name: answer }).click();
    await expect(page.getByText(/^Partial data/)).toBeVisible({ visible: answer === "Cut short" });

    expect(await Saved.from(page)).toEqual({ name: "parts.csv", text: FILE });
  });
}

test("shows the delete button to an editor only", async ({ page }) => {
  const remove = page.getByRole("button", { name: "Delete parts" });
  await expect(remove).toBeVisible();
  await page.getByRole("button", { name: "As viewer" }).click();
  await expect(remove).toHaveCount(0);
  await expect(page.getByText("Only an editor is shown the delete button.")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme}, with the partial notice`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.getByRole("button", { name: "Cut short" }).click();
    await expect(page.getByText(/^Partial data/)).toBeVisible();
    expect(await AxeFindings.on(page)).toEqual([]);
  });
}
