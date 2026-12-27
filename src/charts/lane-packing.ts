export interface Interval {
  readonly start: number;
  readonly end: number;
}

/** A height in use: where its last span ends and where it started. */
interface Height {
  readonly index: number;
  readonly end: number;
  readonly lastStart: number;
}

/** The heights in use as a binary heap, the one that was freed first on top. */
class Heights {
  private readonly held: Height[] = [];

  get count(): number {
    return this.held.length;
  }

  get first(): Height | undefined {
    return this.held[0];
  }

  private static isBefore(one: Height, other: Height): boolean {
    return one.end < other.end || (one.end === other.end && one.lastStart < other.lastStart);
  }

  add(height: Height): void {
    let at = this.held.push(height) - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (!Heights.isBefore(height, this.held[parent]!)) break;
      this.held[at] = this.held[parent]!;
      at = parent;
    }
    this.held[at] = height;
  }

  /** Puts `height` in place of the first one. */
  replaceFirst(height: Height): void {
    let at = 0;
    for (let child = 1; child < this.held.length; child = at * 2 + 1) {
      const right = this.held[child + 1];
      if (right && Heights.isBefore(right, this.held[child]!)) child += 1;
      if (!Heights.isBefore(this.held[child]!, height)) break;
      this.held[at] = this.held[child]!;
      at = child;
    }
    this.held[at] = height;
  }
}

/**
 * The spans of one lane spread over as few heights as keep apart those that overlap: those that share time or start at
 * the same instant. Spans that only touch may share one.
 */
export class LanePacking {
  private constructor(
    /** The height of each span, in the order they were given. */
    readonly heights: readonly number[],
    readonly count: number,
  ) {}

  static of(spans: readonly Interval[]): LanePacking {
    const order = spans.map((_, at) => at).sort((one, other) => spans[one]!.start - spans[other]!.start);
    const heights = new Array<number>(spans.length);
    const used = new Heights();
    for (const at of order) {
      const { start, end } = spans[at]!;
      const freed = used.first;
      const isFree = freed !== undefined && freed.end <= start && freed.lastStart < start;
      const index = isFree ? freed.index : used.count;
      if (isFree) used.replaceFirst({ index, end, lastStart: start });
      else used.add({ index, end, lastStart: start });
      heights[at] = index;
    }
    return new LanePacking(heights, used.count);
  }
}
