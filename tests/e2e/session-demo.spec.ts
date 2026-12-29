import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const REJECTED = "We could not sign you in. Check your details and try again.";
const PASSWORD = "open-sesame";
const WARNING_WAIT = { timeout: 30_000 };

/** The playground's session section, as a person drives it. */
class SessionSection {
  readonly root: Locator;
  readonly product: Locator;
  readonly server: Locator;

  private constructor(private readonly page: Page) {
    this.root = page.getByRole("region", { name: "Session", exact: true });
    this.product = this.root.getByRole("group", { name: "The product", exact: true });
    this.server = this.root.getByRole("group", { name: "Simulated server, not part of the product" });
  }

  static async open(page: Page): Promise<SessionSection> {
    await page.goto("/");
    const section = new SessionSection(page);
    await expect(section.product.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    return section;
  }

  async useToken(): Promise<void> {
    await this.root.getByRole("button", { name: "Token", exact: true }).click();
    await expect(this.root.getByRole("button", { name: "Token", exact: true })).toHaveAttribute("aria-pressed", "true");
  }

  async signIn(email = "ana@example.com", password = PASSWORD): Promise<void> {
    await this.product.getByLabel("Email").fill(email);
    await this.product.getByLabel("Password").fill(password);
    await this.product.getByRole("button", { name: "Sign in", exact: true }).click();
  }

  async signedIn(): Promise<void> {
    await this.signIn();
    await expect(this.account).toContainText("Ana Ruiz");
    await expect(this.product.getByRole("cell", { name: "A-1001" })).toBeVisible();
  }

  get account(): Locator {
    return this.product.getByRole("button", { name: /Ana Ruiz|Marco Díaz/ });
  }

  control(name: string): Locator {
    return this.server.getByRole("button", { name, exact: true });
  }

  get lastCommand(): Locator {
    return this.product.getByTestId("last-command");
  }

  get count(): Locator {
    return this.server.getByTestId("request-count");
  }

  get warning(): Locator {
    return this.page.getByRole("dialog", { name: "Your session is about to close" });
  }
}

test("refuses a wrong password, an unknown account and a locked one with the same words", async ({ page }) => {
  const shown: string[] = [];
  let section!: SessionSection;
  // A page per attempt: an alert already on screen would pass for the next answer, and a second refusal is
  // announced from the other live region.
  for (const name of ["Wrong password", "Unknown account", "Locked account"]) {
    section = await SessionSection.open(page);
    const before = Number(await section.count.textContent());
    await section.control(name).click();
    await expect(section.count).toHaveText(String(before + 1));
    await expect(section.product.getByRole("alert").filter({ hasText: /\S/ })).toHaveText(REJECTED);
    shown.push(await section.product.locator("form").innerHTML());
  }
  expect(new Set(shown).size).toBe(1);
  await expect(section.server).toContainText("account_locked");
  await expect(section.product).not.toContainText("account_locked");
});

test("says when to wait and when signing in is not available", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.control("Too many attempts").click();
  await expect(section.product).toContainText("Too many attempts. Wait 2 minutes and try again.");
  await section.control("Service unavailable").click();
  await expect(section.product).toContainText("Signing in is not available right now.");
});

for (const mode of ["cookie", "token"]) {
  test(`signs in with a ${mode}, shows who is in and saves what was written`, async ({ page }) => {
    const section = await SessionSection.open(page);
    if (mode === "token") await section.useToken();
    await section.signedIn();
    await expect(section.account).toContainText("Analyst");
    await section.account.click();
    await expect(section.product).toContainText("Order editor");

    await section.product.getByLabel("Note").fill("ring the customer");
    await section.product.getByRole("button", { name: "Save", exact: true }).click();
    await expect(section.lastCommand).toContainText("Sent once: 200");
    await expect(section.lastCommand).toContainText("ring the customer");
    await section.product.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(section.lastCommand).toContainText("GET /orders");

    await section.account.click();
    await section.product.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(section.product).toContainText("You have signed out.");
  });
}

test("renews an expired token and sends the read again", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.useToken();
  await section.signedIn();
  await section.control("Expire the credential").click();
  await expect(section.lastCommand).toContainText("Sent twice: 401, then 200");
  await expect(section.account).toBeVisible();
});

test("ends the session when a cookie expires, as there is nothing to renew", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.signedIn();
  await expect(section.control("Refuse the renewal")).toBeDisabled();
  await section.control("Expire the credential").click();
  await expect(section.product).toContainText("Your session has expired.");
});

test("ends the session when the renewal is refused", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.useToken();
  await section.signedIn();
  await section.control("Refuse the renewal").click();
  await expect(section.product).toContainText("Your session has expired.");
});

test("explains a removed permission and keeps the person in", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.signedIn();
  await section.control("Remove the permission to save").click();
  await expect(section.product).toContainText("You do not have permission");
  await expect(section.product).toContainText("Saving orders needs the order editor role.");
  await expect(section.account).toBeVisible();
  await section.product.getByRole("button", { name: "Go back" }).click();
  await expect(section.product.getByRole("button", { name: "Save", exact: true })).toBeVisible();
});

test("says the server has not confirmed a sign-out and lets it be tried again", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.signedIn();
  await section.control("Sign out while the server fails").click();
  await expect(section.product).toContainText("The server has not confirmed that you signed out.");
  await expect(section.product).toContainText("reloading would sign you in again");
  await section.product.getByRole("button", { name: "Try again" }).click();
  await expect(section.product).not.toContainText("has not confirmed");
  await expect(section.product).toContainText("You have signed out.");
});

for (const mode of ["cookie", "token"]) {
  test(`follows another person signing in elsewhere, with a ${mode}`, async ({ page }) => {
    const section = await SessionSection.open(page);
    if (mode === "token") await section.useToken();
    await section.signedIn();
    await section.control("Another person signs in in another tab").click();
    await expect(section.account).toContainText("Marco Díaz");
    await expect(section.account).toContainText("Viewer");
  });
}

test("warns about ten seconds after the time is shortened, and stays on request", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.signedIn();
  await section.product.getByLabel("Note").fill("half written");
  await section.control("Warn in 10 s: inactivity").click();
  await expect(section.server).toContainText(/closes in 1 min/i);
  await expect(section.warning).toBeVisible(WARNING_WAIT);
  await section.warning.getByRole("button", { name: "Stay signed in" }).click();
  await expect(section.warning).toBeHidden();
  await expect(section.product.getByLabel("Note")).toHaveValue("half written");
});

test("offers no staying when the maximum length is what runs out", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.signedIn();
  await section.control("Warn in 10 s: maximum length").click();
  await expect(section.warning).toBeVisible(WARNING_WAIT);
  await expect(section.warning.getByRole("button", { name: "Stay signed in" })).toHaveCount(0);
  await section.warning.getByRole("button", { name: "Go back and save" }).click();
  await expect(section.warning).toBeHidden();
});

test("asks the server little while the person works", async ({ page }) => {
  const section = await SessionSection.open(page);
  await section.signedIn();
  // The first activity is told to the server at once, and pressing "Reset" is activity too: let it go by first.
  await section.product.getByLabel("Note").press("a");
  await expect(section.server).toContainText("/auth/session/extend");
  await section.server.getByRole("button", { name: "Reset the count" }).click();
  await expect(section.count).toHaveText("0");
  for (let step = 0; step < 20; step += 1) await section.product.getByLabel("Note").press("a");
  await page.waitForTimeout(1000);
  await expect(section.count).toHaveText("0");
});

test("follows a sign-out made in a second tab", async ({ context }) => {
  const [first, second] = [await context.newPage(), await context.newPage()];
  const one = await SessionSection.open(first);
  const other = await SessionSection.open(second);
  await one.signedIn();
  await other.signedIn();
  await one.account.click();
  await one.product.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(other.product).toContainText("You have signed out.");
  await expect(one.root).toContainText("not shared between tabs");
});

for (const theme of ["light", "dark"]) {
  test(`has no WCAG A/AA violations in the ${theme} theme, signed out, signed in and warned`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("loom.theme", value), theme);
    const section = await SessionSection.open(page);
    const violations = async () => {
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      return results.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(" | ")}`);
    };
    await section.control("Wrong password").click();
    await expect(section.product).toContainText(REJECTED);
    expect(await violations()).toEqual([]);
    await section.signedIn();
    await section.control("Remove the permission to save").click();
    await expect(section.product).toContainText("You do not have permission");
    expect(await violations()).toEqual([]);
    await section.control("Warn in 10 s: maximum length").click();
    await expect(section.warning).toBeVisible(WARNING_WAIT);
    expect(await violations()).toEqual([]);
  });
}

test("does not overflow sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const section = await SessionSection.open(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await section.control("Locked account").click();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await section.signedIn();
  await section.account.click();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await section.control("Remove the permission to save").click();
  await expect(section.product).toContainText("You do not have permission");
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test.describe("signing in with Google", () => {
  for (const mode of ["cookie", "token"]) {
    test(`goes to Google, comes back and opens a session with a ${mode}`, async ({ page }) => {
      const section = await SessionSection.open(page);
      if (mode === "token") await section.useToken();
      const google = section.product.getByRole("link", { name: "Sign in with Google", exact: true });
      await expect(google).toHaveAttribute("href", /^\/auth\/login\?return_to=/);
      await google.click();
      await expect(section.product.getByRole("heading", { name: "Google (simulated)" })).toBeFocused();
      await section.product.getByRole("button", { name: "Marco Díaz", exact: true }).click();
      await expect(section.account).toContainText("Marco Díaz");
      await expect(section.product.getByRole("cell", { name: "A-1001" })).toBeVisible();
    });
  }

  test("says the same when the person cancels and when the account has no access", async ({ page }) => {
    const section = await SessionSection.open(page);
    const google = section.product.getByRole("link", { name: "Sign in with Google", exact: true });
    const alert = section.product.getByRole("alert").filter({ hasText: /\S/ });
    for (const name of ["An account without access", "Cancel"]) {
      await google.click();
      await expect(alert).toHaveCount(0);
      await section.product.getByRole("button", { name, exact: true }).click();
      await expect(alert).toHaveText(REJECTED);
      await expect(google).toBeFocused();
    }
    await google.click();
    await section.product.getByRole("button", { name: "Google does not answer", exact: true }).click();
    await expect(alert).toContainText("Signing in is not available right now.");
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`draws the official mark, whole and accessible, in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const section = await SessionSection.open(page);
      const google = section.product.getByRole("link", { name: "Sign in with Google", exact: true });
      const mark = google.locator("img");
      await expect(mark).toHaveJSProperty("complete", true);
      expect(await mark.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      await expect(mark).toHaveCSS("width", "20px");
      await expect(mark).toHaveCSS("height", "20px");
      const { violations } = await new AxeBuilder({ page }).include("[aria-label='The product']").analyze();
      expect(violations).toEqual([]);
    });
  }
});
