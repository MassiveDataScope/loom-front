import { vi } from "vitest";

/** One thing drawn, with the colour it was drawn in. */
export interface Drawn {
  readonly op: "fillText" | "fillRect" | "fill" | "stroke" | "drawImage" | "translate";
  readonly style: string;
  readonly args: readonly unknown[];
  /** The writing direction and alignment a text was drawn with. */
  readonly writing: string;
}

/**
 * jsdom has no canvas: one that keeps what was drawn on it. A character is 8 pixels wide. The canvas last turned into
 * a blob is the picture.
 */
export class RecordingCanvas {
  readonly drawn: Drawn[] = [];
  picture: HTMLCanvasElement | undefined;

  static install(): RecordingCanvas {
    const recording = new RecordingCanvas();
    const context = recording.context();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context) as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done) {
      recording.picture = this;
      done(new Blob(["picture"], { type: "image/png" }));
    });
    return recording;
  }

  get texts(): string[] {
    return this.drawn.filter(({ op }) => op === "fillText").map(({ args }) => args[0] as string);
  }

  of(op: Drawn["op"]): Drawn[] {
    return this.drawn.filter((drawn) => drawn.op === op);
  }

  private context() {
    const state = { fillStyle: "", strokeStyle: "", direction: "ltr", textAlign: "start" };
    const record = (op: Drawn["op"], style: () => string) => {
      return (...args: unknown[]) =>
        void this.drawn.push({ op, style: style(), args, writing: `${state.direction} ${state.textAlign}` });
    };
    const nothing = () => undefined;
    return Object.assign(state, {
      measureText: (text: string) => ({ width: text.length * 8 }),
      fillText: record("fillText", () => state.fillStyle),
      fillRect: record("fillRect", () => state.fillStyle),
      fill: record("fill", () => state.fillStyle),
      stroke: record("stroke", () => state.strokeStyle),
      drawImage: record("drawImage", () => ""),
      translate: record("translate", () => ""),
      ...Object.fromEntries(
        [
          "arc",
          "beginPath",
          "clip",
          "closePath",
          "lineTo",
          "moveTo",
          "rect",
          "restore",
          "save",
          "scale",
          "setLineDash",
          "setTransform",
        ].map((name) => [name, nothing]),
      ),
    });
  }
}
