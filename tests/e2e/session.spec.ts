import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { StrictSite } from "../support/strict-site";
import { OTHER_PASSWORD, PASSWORD, REFUSAL_DETAIL, SessionServer, WRONG_PASSWORD } from "./session-server";

/** What must never be found anywhere a person or a script can read. */
const SECRETS = ["secret-", PASSWORD, OTHER_PASSWORD, WRONG_PASSWORD, REFUSAL_DETAIL];

/** Two pages of the product in one browser, and everything they say. */
class TwoTabs {
  private readonly said: string[] = [];

  private constructor(
    readonly first: Page,
    readonly second: Page,
  ) {}

  static async open(context: BrowserContext, url: string): Promise<TwoTabs> {
    // A third listener on the product's channel, which keeps whatever travels on it.
    await context.addInitScript(() => {
      const heard: string[] = [];
      new BroadcastChannel("loom-session:e2e").onmessage = ({ data }) => heard.push(JSON.stringify(data));
      Object.assign(window, { heard });
    });
    const tabs = new TwoTabs(await context.newPage(), await context.newPage());
    for (const page of [tabs.first, tabs.second]) {
      page.on("console", (message) => tabs.said.push(message.text()));
      page.on("pageerror", (error) => tabs.said.push(String(error)));
      await page.goto(url);
      await expect(page.locator("#session")).toHaveText("ended");
    }
    return tabs;
  }

  async signIn(password: string): Promise<void> {
    await this.first.getByLabel("Password").fill(password);
    await this.first.getByRole("button", { name: "Sign in" }).click();
  }

  /** Fails if a credential, the password or the refusal's detail can be read anywhere. */
  async expectNoSecrets(): Promise<void> {
    const found = [...this.said];
    for (const page of [this.first, this.second]) {
      found.push(page.url(), await page.content());
      found.push(
        await page.evaluate(() =>
          JSON.stringify([
            { ...localStorage },
            { ...sessionStorage },
            (window as unknown as { heard: string[] }).heard,
            document.cookie,
            [...document.querySelectorAll("input")].map((input) => input.value),
          ]),
        ),
      );
    }
    const everything = found.join("\n");
    for (const secret of SECRETS) expect(everything).not.toContain(secret);
    expect(everything).not.toContain("Content Security Policy");
    expect(everything).not.toContain("TrustedHTML");
  }

  heard(page: Page): Promise<string[]> {
    return page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  }
}

const server = new SessionServer();
let site: StrictSite;

test.describe.configure({ mode: "serial" });
test.use({ ignoreHTTPSErrors: true });
test.beforeAll(async () => {
  // Over HTTPS: cookie mode keeps its CSRF value in a `Secure` cookie.
  site = await StrictSite.start("tests/e2e/strict-session", server.handle, { isSecure: true });
});
test.afterAll(() => site.stop());
test.beforeEach(() => server.reset());

for (const mode of ["cookie", "token"] as const) {
  test.describe(`a session in ${mode} mode, under a strict policy`, () => {
    let tabs: TwoTabs;

    test.beforeEach(async ({ context }) => {
      tabs = await TwoTabs.open(context, `${site.url}#${mode}`);
      await tabs.signIn(WRONG_PASSWORD);
      await expect(tabs.first.locator("#failure")).toHaveText("rejected");
      await tabs.signIn(PASSWORD);
      for (const page of [tabs.first, tabs.second]) await expect(page.locator("#session")).toHaveText("open Ada");
    });

    test("renews once for ten requests refused at once, with no error", async () => {
      server.expireCredential();
      await tabs.first.getByRole("button", { name: "Load ten" }).click();
      await expect(tabs.first.locator("#requests")).toHaveText("10 ok, 0 failed");
      expect(server.renewals).toBe(1);
      await tabs.expectNoSecrets();
    });

    test("never renews in two tabs at once", async () => {
      server.expireCredential();
      await Promise.all(
        [tabs.first, tabs.second].map((page) => page.getByRole("button", { name: "Load ten" }).click()),
      );
      for (const page of [tabs.first, tabs.second]) {
        await expect(page.locator("#requests")).toHaveText("10 ok, 0 failed");
      }
      expect(server.mostRenewalsAtOnce).toBe(1);
      await tabs.expectNoSecrets();
    });

    test("signing out in one tab shows in the other in under a second", async () => {
      await tabs.first.getByRole("button", { name: "Sign out" }).click();
      await expect(tabs.second.locator("#session")).toHaveText("ended signed_out", { timeout: 1_000 });
      await expect(tabs.first.locator("#session")).toHaveText("ended signed_out confirmed");
      expect(await tabs.heard(tabs.second)).toContain('{"kind":"ended","reason":"signed_out"}');
      await tabs.expectNoSecrets();
    });

    test("an expired session found in one tab shows in the other in under a second", async () => {
      server.endSession();
      await tabs.first.getByRole("button", { name: "Load ten" }).click();
      await expect(tabs.second.locator("#session")).toHaveText("ended expired", { timeout: 1_000 });
      await expect(tabs.first.locator("#session")).toHaveText("ended expired");
      await expect(tabs.first.locator("#requests")).toHaveText("0 ok, 10 failed session_ended");
      await tabs.expectNoSecrets();
    });

    /** At the identity provider, from the second tab, without the product there hearing of it. */
    const signInAsBobQuietly = () =>
      tabs.second.evaluate(
        (password) => fetch("/api/login", { method: "POST", body: JSON.stringify({ password }) }),
        OTHER_PASSWORD,
      );

    test("sends nothing of one person as another who signed in behind the first tab", async () => {
      await signInAsBobQuietly();
      server.expireCredential();

      await tabs.first.getByRole("button", { name: "Order" }).click();

      await expect(tabs.first.locator("#requests")).toHaveText("0 ok, 1 failed session_ended");
      await expect(tabs.first.locator("#session")).toHaveText("open Bob");
      // Never repeated. Token mode sends Ada's expired token once; cookie mode sees the cookie is not hers first.
      expect(server.orders).toEqual(mode === "token" ? [{ method: "POST", by: "Ada", isApplied: false }] : []);
      expect((await tabs.heard(tabs.second)).join()).not.toContain("ended");
      await expect(tabs.second.locator("#session")).toContainText("open");
      await tabs.second.reload();
      await expect(tabs.second.locator("#session")).toHaveText("open Bob");
      await expect(tabs.first.locator("#session")).toHaveText("open Bob");
      await tabs.expectNoSecrets();
    });

    for (const [name, method] of [
      ["Order", "POST"],
      ["Read", "GET"],
    ] as const) {
      test(`sends no ${method} under a live cookie of another person, unheard of`, async () => {
        await signInAsBobQuietly();

        await tabs.first.getByRole("button", { name }).click();

        if (mode === "token") {
          // The token is the tab's own: it goes on as Ada until it has to renew.
          await expect(tabs.first.locator("#requests")).toHaveText("1 ok, 0 failed");
          expect(server.orders).toEqual([{ method, by: "Ada", isApplied: true }]);
          await expect(tabs.first.locator("#session")).toHaveText("open Ada");
        } else {
          await expect(tabs.first.locator("#requests")).toHaveText("0 ok, 1 failed session_ended");
          await expect(tabs.first.locator("#session")).toHaveText("open Bob");
          expect(server.orders).toEqual([]);
        }
        await tabs.expectNoSecrets();
      });
    }

    test("signs out the person who asks, although they signed in again in the other tab", async () => {
      await tabs.second.evaluate(
        (password) => fetch("/api/login", { method: "POST", body: JSON.stringify({ password }) }),
        PASSWORD,
      );

      await tabs.first.getByRole("button", { name: "Sign out" }).click();

      await expect(tabs.first.locator("#session")).toHaveText("ended signed_out confirmed");
      await expect(tabs.second.locator("#session")).toHaveText("ended signed_out", { timeout: 1_000 });
      await tabs.second.reload();
      await expect(tabs.second.locator("#session")).toHaveText("ended");
      await tabs.expectNoSecrets();
    });

    test("signing out a tab that has not heard of another person signs that person out nowhere", async () => {
      await signInAsBobQuietly();
      await tabs.first.getByRole("button", { name: "Sign out" }).click();

      if (mode === "cookie") {
        await expect(tabs.first.locator("#session")).toHaveText("ended signed_out unconfirmed");
        expect((await tabs.heard(tabs.second)).join()).not.toContain("ended");
        await tabs.second.reload();
        await expect(tabs.second.locator("#session")).toHaveText("open Bob");
      } else {
        await expect(tabs.first.locator("#session")).toHaveText("ended signed_out confirmed");
      }
      await tabs.expectNoSecrets();
    });
  });
}
