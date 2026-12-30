import { expect, type Page } from "@playwright/test";

/** The playground served to the tests, on which every section shares one long page. */
export class Playground {
  /**
   * Opens it and waits for the two sections that fill in late and push down what is below them. WebKit does not
   * anchor the scroll, so a press under way while the page grows is released beside its button.
   */
  static async open(page: Page, address = "/"): Promise<void> {
    await page.goto(address);
    await expect(page.getByRole("button", { name: "Open Alpha", exact: true })).toBeVisible();
    const product = page.getByRole("group", { name: "The product", exact: true });
    await expect(product.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  }
}
