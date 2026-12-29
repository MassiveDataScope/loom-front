import { PictureSheet, type PictureContent, type PictureText } from "./picture-sheet.js";
import { SwatchInk } from "./picture-swatch.js";

/**
 * A chart on screen as a PNG. It takes from the chart what is marked with `data-picture`, and styles it as it is
 * styled there. All of it is read in one turn, so the picture is of one moment.
 */
export class ChartPicture {
  /** @param root - The element around the chart; its `data-chart` says that the rows are still on their way. */
  constructor(private readonly root: HTMLElement) {}

  /**
   * `null` while nothing is drawn, the drawing is of rows from before, or the chart is not on screen.
   *
   * @throws Error when the browser cannot encode what was drawn.
   */
  async toBlob(): Promise<Blob | null> {
    const plot = this.root.querySelector<HTMLElement>('[role="application"]')!;
    const surfaces = [...plot.querySelectorAll("canvas")].filter(
      (surface) => getComputedStyle(surface).display !== "none",
    );
    if (surfaces.length === 0 || this.isUnseen(plot)) return null;
    return new PictureSheet(this.contentOn(plot, surfaces), window.devicePixelRatio || 1).compose();
  }

  /** Dimmed as stale, without a box, or hidden. */
  private isUnseen(plot: HTMLElement): boolean {
    return (
      plot.dataset.stale === "true" ||
      !plot.clientWidth ||
      !plot.clientHeight ||
      getComputedStyle(plot).visibility === "hidden"
    );
  }

  private contentOn(plot: HTMLElement, surfaces: readonly HTMLCanvasElement[]): PictureContent {
    const style = getComputedStyle(this.root);
    const loading = this.root.dataset.chart;
    return {
      above: [
        { text: plot.getAttribute("aria-label")!, style },
        ...(loading ? [{ text: loading, style }] : []),
        ...this.textsOf("notice"),
      ],
      surfaces,
      entries: this.textsOf("entry").map((text) => ({
        ...text,
        swatch: new SwatchInk(text.element.querySelector("svg")!),
      })),
      below: this.textsOf("note"),
      ground: this.ground(),
    };
  }

  private textsOf(kind: string): (PictureText & { readonly element: Element })[] {
    return [...this.root.querySelectorAll(`[data-picture="${kind}"]`)].map((element) => ({
      element,
      text: element.textContent,
      style: getComputedStyle(element),
    }));
  }

  /** The theme's ground as it resolves here: a canvas takes no token. */
  private ground(): string {
    this.root.style.backgroundColor = "var(--nt-color-bg)";
    const ground = getComputedStyle(this.root).backgroundColor;
    this.root.style.backgroundColor = "";
    return ground;
  }
}
