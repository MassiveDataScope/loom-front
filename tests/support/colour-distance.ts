/** How a colour is seen: by typical colour vision, or with one of the two common red–green deficiencies. */
export const VISIONS = ["typical", "deuteranopia", "protanopia"] as const;
export type Vision = (typeof VISIONS)[number];

type Triple = readonly [number, number, number];

/** Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear RGB. */
const DEFICIENCIES: Readonly<Record<Exclude<Vision, "typical">, readonly [Triple, Triple, Triple]>> = {
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
};

/** Distance between two `#rrggbb` colours in OKLab, times 100, as one vision sees them. */
export class ColourDistance {
  constructor(private readonly vision: Vision) {}

  between(one: string, other: string): number {
    const [a, b] = [this.okLab(one), this.okLab(other)];
    return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  private okLab(hex: string): Triple {
    const [r, g, b] = this.seen(this.linearRgb(hex));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }

  private seen(rgb: Triple): Triple {
    if (this.vision === "typical") return rgb;
    const [red, green, blue] = DEFICIENCIES[this.vision].map((row) =>
      Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])),
    ) as [number, number, number];
    return [red, green, blue];
  }

  private linearRgb(hex: string): Triple {
    const channel = (start: number): number => {
      const value = parseInt(hex.slice(start, start + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return [channel(1), channel(3), channel(5)];
  }
}
