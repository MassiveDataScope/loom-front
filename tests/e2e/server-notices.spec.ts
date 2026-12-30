import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Playground } from "../support/playground";

interface NotificationLog {
  readonly asked: number;
  readonly shown: readonly { readonly text: string; readonly tag?: string }[];
}

/** Stands in for the browser's `Notification`, which no test can answer or see. */
class FakeNotifications {
  static async install(page: Page): Promise<FakeNotifications> {
    await page.addInitScript(() => {
      const log = { asked: 0, shown: [] as { text: string; tag?: string }[] };
      class Fake {
        static permission = "default";
        static async requestPermission(): Promise<string> {
          log.asked += 1;
          Fake.permission = "granted";
          return Fake.permission;
        }
        constructor(text: string, { tag }: { tag?: string } = {}) {
          log.shown.push({ text, tag });
        }
        close(): void {}
      }
      Object.assign(window, { Notification: Fake, notificationLog: log });
    });
    return new FakeNotifications(page);
  }

  private constructor(private readonly page: Page) {}

  read(): Promise<NotificationLog> {
    return this.page.evaluate(() => (window as unknown as { notificationLog: NotificationLog }).notificationLog);
  }

  async hidePage(): Promise<void> {
    await this.page.evaluate(() =>
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }),
    );
  }
}

test("asks for no permission until the person does (FR-030)", async ({ page }) => {
  const notifications = await FakeNotifications.install(page);
  await Playground.open(page);
  await page.getByRole("button", { name: "Finish a job", exact: true }).click();
  await expect(page.getByRole("region", { name: "Notifications (F8)" }).getByRole("listitem")).toHaveCount(1);
  expect(await notifications.read()).toEqual({ asked: 0, shown: [] });

  await page.getByRole("button", { name: "Allow desktop notifications" }).click();
  await expect(page.getByText("Desktop notifications: granted")).toBeVisible();
  expect((await notifications.read()).asked).toBe(1);
});

test("raises one notice, inside and outside the page, for an event repeated 10 times (SC-007)", async ({ page }) => {
  const notifications = await FakeNotifications.install(page);
  await Playground.open(page);
  await page.getByRole("button", { name: "Allow desktop notifications" }).click();
  await expect(page.getByText("Desktop notifications: granted")).toBeVisible();
  await notifications.hidePage();
  await page.getByRole("button", { name: "Finish the same job 10 times" }).click();

  await expect(page.getByRole("region", { name: "Notifications (F8)" }).getByRole("listitem")).toHaveCount(1);
  const { shown } = await notifications.read();
  expect(shown).toHaveLength(1);
  // It may show on a locked screen: no name of the job.
  expect(shown[0]?.text).toBe("A job has finished");
});

test("survives an event the product cannot read, and says so (FR-029)", async ({ page }) => {
  await Playground.open(page);
  await page.getByRole("button", { name: "Send an event it cannot read" }).click();
  await expect(page.getByText("Events not understood: 1")).toBeVisible();
  await page.getByRole("button", { name: "Finish a job", exact: true }).click();
  const notices = page.getByRole("region", { name: "Notifications (F8)" }).getByRole("listitem");
  await expect(notices).toHaveCount(1);
  await expect(notices).toHaveCSS("opacity", "1");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
