import type { Locator, Page } from "@playwright/test";

/** The "Charts" panel of the playground, as a person uses it. */
export class ChartPanel {
  readonly plot: Locator;
  readonly detail: Locator;
  readonly announcement: Locator;

  constructor(
    private readonly page: Page,
    name = "Load over time",
  ) {
    this.plot = page.getByRole("application", { name });
    this.detail = page.getByTestId("chart-detail");
    this.announcement = page.getByTestId("chart-announcement");
  }

  async show(sample: string): Promise<void> {
    await this.page.getByRole("group", { name: "Sample" }).getByRole("button", { name: sample, exact: true }).click();
  }

  /** How many opaque pixels of the drawing have each `r,g,b` that is not a grey. */
  colours(): Promise<Record<string, number>> {
    return this.plot.evaluate((plot) => {
      const found: Record<string, number> = {};
      for (const canvas of plot.querySelectorAll("canvas")) {
        if (canvas.width === 0 || getComputedStyle(canvas).display === "none") continue;
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        for (let at = 0; at < data.length; at += 4) {
          const [red, green, blue, alpha] = [data[at]!, data[at + 1]!, data[at + 2]!, data[at + 3]!];
          if (alpha < 255 || Math.max(red, green, blue) - Math.min(red, green, blue) < 24) continue;
          const key = `${red},${green},${blue}`;
          found[key] = (found[key] ?? 0) + 1;
        }
      }
      return found;
    });
  }
}
