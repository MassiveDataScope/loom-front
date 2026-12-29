import type { Page } from "@playwright/test";

export type Rgb = readonly [number, number, number];

/** What a decoded PNG of a chart holds, in device pixels. */
export interface PictureReading {
  readonly width: number;
  readonly height: number;
  /** The drawing of the chart as it is on screen. */
  readonly drawing: { readonly width: number; readonly height: number };
  /** The row the drawing was found at, pixel for pixel; -1 when it is not there. */
  readonly drawingTop: number;
  readonly corner: Rgb;
  /** Pixels that differ from the ground in the margin left and right of everything. */
  readonly inkInMargins: number;
  /** How many runs of inked rows lie above the drawing: the lines of the title and of the notices. */
  readonly linesAbove: number;
  /** How many pixels of each colour asked for lie above and below the drawing and inside it. */
  readonly above: number[];
  readonly inside: number[];
  readonly below: number[];
  readonly bytes: Buffer;
}

interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: string;
}

interface Decoded {
  readonly ratio: number;
  readonly png: string;
  readonly picture: Pixels;
  readonly drawing: Pixels;
}

/** A rectangle of RGBA pixels. */
class Raster {
  private readonly data: Buffer;
  readonly width: number;
  readonly height: number;

  constructor({ width, height, data }: Pixels) {
    this.width = width;
    this.height = height;
    this.data = Buffer.from(data, "base64");
  }

  at(x: number, y: number): Rgb {
    const offset = (y * this.width + x) * 4;
    return [this.data[offset]!, this.data[offset + 1]!, this.data[offset + 2]!];
  }

  isNear(x: number, y: number, colour: Rgb): boolean {
    return this.at(x, y).every((value, channel) => Math.abs(value - colour[channel]!) <= 6);
  }

  /** Up to about 200 opaque pixels, spread over all of them. */
  samples(): (readonly [number, number])[] {
    const opaque: (readonly [number, number])[] = [];
    for (let pixel = 0; pixel < this.width * this.height; pixel += 1) {
      if (this.data[pixel * 4 + 3] === 255) opaque.push([pixel % this.width, Math.floor(pixel / this.width)]);
    }
    return opaque.filter((_, index) => index % Math.ceil(opaque.length / 200) === 0);
  }
}

/** A picture beside the drawing it should hold. */
class Analysis {
  private readonly picture: Raster;
  private readonly drawing: Raster;
  private readonly margin: number;

  constructor(private readonly decoded: Decoded) {
    this.picture = new Raster(decoded.picture);
    this.drawing = new Raster(decoded.drawing);
    this.margin = 12 * decoded.ratio;
  }

  reading(colours: readonly Rgb[]): PictureReading {
    const { picture, drawing } = this;
    const drawingTop = this.drawingTop();
    const bottom = drawingTop + drawing.height;
    return {
      width: picture.width,
      height: picture.height,
      drawing: { width: drawing.width, height: drawing.height },
      drawingTop,
      corner: picture.at(0, 0),
      inkInMargins: this.inkInMargins(),
      linesAbove: this.linesIn(drawingTop),
      above: this.count(colours, 0, drawingTop),
      inside: this.count(colours, drawingTop, bottom),
      below: this.count(colours, bottom, picture.height),
      bytes: Buffer.from(this.decoded.png, "base64"),
    };
  }

  private drawingTop(): number {
    const samples = this.drawing.samples();
    const isAt = (top: number) =>
      samples.every(([x, y]) => this.picture.isNear(x + this.margin, y + top, this.drawing.at(x, y)));
    for (let top = 0; top <= this.picture.height - this.drawing.height; top += 1) if (isAt(top)) return top;
    return -1;
  }

  private isInked(x: number, y: number): boolean {
    return !this.picture.isNear(x, y, this.picture.at(0, 0));
  }

  private inkInMargins(): number {
    const { width, height } = this.picture;
    const [left, right] = [this.margin - 2, width - this.margin + 2];
    let inked = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < left; x += 1) if (this.isInked(x, y)) inked += 1;
      for (let x = right; x < width; x += 1) if (this.isInked(x, y)) inked += 1;
    }
    return inked;
  }

  private linesIn(bottom: number): number {
    const columns = Array.from({ length: this.picture.width }, (_, x) => x);
    const rows = Array.from({ length: Math.max(0, bottom) }, (_, y) => columns.some((x) => this.isInked(x, y)));
    return rows.filter((isInked, y) => isInked && !rows[y - 1]).length;
  }

  private count(colours: readonly Rgb[], from: number, to: number): number[] {
    return colours.map((colour) => {
      let found = 0;
      for (let y = from; y < to; y += 1) {
        for (let x = 0; x < this.picture.width; x += 1) if (this.picture.isNear(x, y, colour)) found += 1;
      }
      return found;
    });
  }
}

export class PictureProbe {
  /** Asks a chart of the page for its picture and reads the PNG back; `null` when it gives none. */
  static async read(page: Page, name: string, colours: readonly Rgb[] = []): Promise<PictureReading | null> {
    const decoded = await page.evaluate(PictureProbe.inPage, name);
    return decoded && new Analysis(decoded).reading(colours);
  }

  /** Runs in the page, so it stands alone: nothing outside it is there. */
  private static readonly inPage = async (name: string): Promise<Decoded | null> => {
    type Handles = Record<string, { current: { toImage(): Promise<Blob | null> } }>;
    const charts = (window as unknown as { charts: Handles }).charts;
    const blob = await charts[name]!.current.toImage();
    if (!blob) return null;
    const base64 = async (part: Blob) => {
      const bytes = new Uint8Array(await part.arrayBuffer());
      let text = "";
      for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768));
      return btoa(text);
    };
    const pixelsOf = async (source: CanvasImageSource, width: number, height: number) => {
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(source, 0, 0);
      return { width, height, data: await base64(new Blob([context.getImageData(0, 0, width, height).data])) };
    };
    const bitmap = await createImageBitmap(blob);
    const plot = document.querySelectorAll('[role="application"]')[Object.keys(charts).indexOf(name)]!;
    const surface = plot.querySelector<HTMLCanvasElement>("canvas.ts-chart-canvas__scene")!;
    return {
      ratio: devicePixelRatio,
      png: await base64(blob),
      picture: await pixelsOf(bitmap, bitmap.width, bitmap.height),
      drawing: await pixelsOf(surface, surface.width, surface.height),
    };
  };
}
