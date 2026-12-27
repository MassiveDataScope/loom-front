import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LanePacking, type Interval } from "../../../src/charts/lane-packing";

/** Spans overlap when they share time, or start at the same instant. */
class Overlaps {
  static between(one: Interval, other: Interval): boolean {
    return one.start === other.start || (one.start < other.end && other.start < one.end);
  }

  /** The most spans any instant holds: fewer heights than this cannot keep them apart. */
  static most(spans: readonly Interval[]): number {
    const at = (instant: number) =>
      spans.filter(({ start, end }) => start === instant || (start < instant && instant < end)).length;
    return Math.max(0, ...spans.map(({ start }) => at(start)));
  }
}

const span = fc
  .tuple(fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 15 }))
  .map(([start, length]) => ({ start, end: start + length }));

describe("LanePacking", () => {
  it("never shares a height between overlapping spans, and wastes none", () => {
    fc.assert(
      fc.property(fc.array(span, { maxLength: 40 }), (spans) => {
        const { heights, count } = LanePacking.of(spans);

        for (const [index, one] of spans.entries()) {
          for (let other = index + 1; other < spans.length; other += 1) {
            if (Overlaps.between(one, spans[other]!)) expect(heights[index]).not.toBe(heights[other]);
          }
        }
        expect(count).toBe(Overlaps.most(spans));
        expect(new Set(heights).size).toBe(count);
      }),
      { numRuns: 500 },
    );
  });

  it("lets spans that only touch share a height", () => {
    const packed = LanePacking.of([
      { start: 10, end: 20 },
      { start: 0, end: 10 },
    ]);

    expect(packed).toEqual({ heights: [0, 0], count: 1 });
  });

  it("packs 50,000 spans that all overlap without comparing each with each", () => {
    const spans = Array.from({ length: 50_000 }, (_, start) => ({ start, end: 100_000 }));
    const before = performance.now();

    expect(LanePacking.of(spans).count).toBe(50_000);
    expect(performance.now() - before).toBeLessThan(500);
  });
});
