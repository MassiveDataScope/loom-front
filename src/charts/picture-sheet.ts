import type { SwatchInk } from "./picture-swatch.js";

/** A text of the picture, styled as the element it comes from. */
export interface PictureText {
  readonly text: string;
  readonly style: CSSStyleDeclaration;
}

export interface PictureEntry extends PictureText {
  readonly swatch: SwatchInk;
}

export interface PictureContent {
  /** The title and then what is said over the drawing, such as that the data is partial. */
  readonly above: readonly PictureText[];
  /** The canvases of the drawing, one over another. */
  readonly surfaces: readonly HTMLCanvasElement[];
  readonly entries: readonly PictureEntry[];
  readonly below: readonly PictureText[];
  readonly ground: string;
}

type Paint = (context: CanvasRenderingContext2D) => void;

const PADDING = 12;
const GAP = 8;
const SWATCH_GAP = 6;
const ENTRY_GAP = 16;
/** Of the font size, what a line of text takes. */
const LINE_HEIGHT = 1.4;

/**
 * Lays out on a new canvas, top to bottom, the title, the notices, the drawing, the legend and the notes. Text wraps
 * at the width of the drawing, which is copied at its own pixels, and follows the writing direction of its element.
 */
export class PictureSheet {
  private readonly canvas = document.createElement("canvas");
  private readonly context = this.canvas.getContext("2d")!;
  private readonly paints: Paint[] = [];
  private readonly width: number;
  private bottom = PADDING;

  constructor(
    private readonly content: PictureContent,
    private readonly ratio: number,
  ) {
    const [surface] = content.surfaces;
    this.width = surface!.width / ratio;
  }

  compose(): Promise<Blob> {
    const { above, entries, below, ground } = this.content;
    for (const text of above) this.addText(text);
    this.addDrawing();
    this.addEntries(entries);
    for (const text of below) this.addText(text);
    const { canvas, context, ratio } = this;
    const width = this.width + 2 * PADDING;
    const height = this.bottom - GAP + PADDING;
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = ground;
    context.fillRect(0, 0, width, height);
    for (const paint of this.paints) paint(context);
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("The chart image could not be encoded"))),
        "image/png",
      );
    });
  }

  private addDrawing(): void {
    const { surfaces } = this.content;
    const y = Math.round(this.bottom);
    const height = surfaces[0]!.height / this.ratio;
    this.paints.push((context) => {
      for (const surface of surfaces) context.drawImage(surface, PADDING, y, this.width, height);
    });
    this.bottom = y + height + GAP;
  }

  private addText(text: PictureText): void {
    const height = this.placeText(text, PADDING, this.bottom, this.width);
    this.bottom += height + GAP;
  }

  /** The entries side by side while they fit, as the legend on screen. */
  private addEntries(entries: readonly PictureEntry[]): void {
    let [x, row] = [0, 0];
    for (const entry of entries) {
      const indent = entry.swatch.width + SWATCH_GAP;
      const needed = indent + this.measure(entry.style, entry.text);
      if (x > 0 && x + needed > this.width) {
        this.bottom += row + GAP / 2;
        [x, row] = [0, 0];
      }
      // Right to left, the row is filled from the right, each sample before its text.
      const isMirrored = entry.style.direction === "rtl";
      const left = PADDING + (isMirrored ? this.width - x - entry.swatch.width : x);
      const textLeft = isMirrored ? PADDING : left + indent;
      const top = this.bottom;
      const height = this.placeText(entry, textLeft, top, this.width - x - indent);
      this.paints.push((context) => entry.swatch.paint(context, left, top + (height - entry.swatch.height) / 2));
      row = Math.max(row, height, entry.swatch.height);
      x += needed + ENTRY_GAP;
    }
    if (entries.length > 0) this.bottom += row + GAP;
  }

  /** Lays a text out in lines and answers the height they take. */
  private placeText({ text, style }: PictureText, x: number, y: number, width: number): number {
    const lines = this.linesOf(style, text, width);
    const lineHeight = Number.parseFloat(style.fontSize) * LINE_HEIGHT || 16;
    const height = lines.length * lineHeight;
    const ground = style.backgroundColor;
    this.paints.push((context) => {
      if (ground) {
        context.fillStyle = ground;
        context.fillRect(x, y, width, height);
      }
      context.font = this.fontOf(style);
      context.fillStyle = style.color;
      context.textBaseline = "middle";
      context.direction = style.direction as CanvasDirection;
      context.textAlign = "start";
      const start = style.direction === "rtl" ? x + width : x;
      lines.forEach((line, index) => context.fillText(line, start, y + (index + 0.5) * lineHeight));
    });
    return height;
  }

  private fontOf({ fontStyle, fontWeight, fontSize, fontFamily }: CSSStyleDeclaration): string {
    return `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
  }

  private measure(style: CSSStyleDeclaration, text: string): number {
    this.context.font = this.fontOf(style);
    return this.context.measureText(text).width;
  }

  /** Words kept whole while they fit on a line of their own; a longer one is cut between characters. */
  private linesOf(style: CSSStyleDeclaration, text: string, width: number): string[] {
    const fits = (line: string) => this.measure(style, line) <= width;
    const lines: string[] = [];
    let line = "";
    const end = () => {
      lines.push(line);
      line = "";
    };
    for (const word of text.trim().split(/\s+/)) {
      if (line && !fits(`${line} ${word}`)) end();
      for (const character of line ? ` ${word}` : word) {
        if (line && !fits(line + character)) end();
        line += character;
      }
    }
    end();
    return lines;
  }
}
