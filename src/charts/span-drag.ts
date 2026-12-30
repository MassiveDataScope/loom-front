import type { ChartPointer } from "./chart-model.js";
import type { ChartSpan } from "./chart-span.js";

/** Pixels across under which a press and release is a click. */
const CLICK_REACH = 4;
/** The main button among those a pointer event says are held. */
const MAIN_BUTTON = 1;

/** The press a drag began with and where its pointer is now, in pixels and in the values of x. */
class Press {
  /** Pixels between where it began and where its pointer is. */
  private distance = 0;
  private end: number;
  /** Whether it ever went far enough not to be a click. */
  isMarking = false;
  /** Dropped while the button is still down: it marks and chooses nothing more. */
  isDropped = false;

  constructor(
    readonly id: number | undefined,
    private readonly startPixel: number,
    readonly start: number,
  ) {
    this.end = start;
  }

  follow(pixel: number, value: number): void {
    this.distance = Math.abs(pixel - this.startPixel);
    this.end = value;
    this.isMarking ||= this.distance >= CLICK_REACH;
  }

  get isWide(): boolean {
    return this.distance >= CLICK_REACH && this.start !== this.end;
  }

  /** The span it marks now, if it marks one. */
  get span(): ChartSpan | undefined {
    if (!this.isMarking || this.isDropped) return undefined;
    return { from: Math.min(this.start, this.end), to: Math.max(this.start, this.end) };
  }
}

/** The one pointer that drags over a plot, and the click its release makes. */
export class SpanDrag {
  private held: Press | undefined;
  private isClickSpent = false;

  /** Any new press leaves no click of an earlier drag to wait for. */
  forgetClick(): void {
    this.isClickSpent = false;
  }

  /** Whether the click now made was a drag's, which then selects nothing. */
  takeClick(): boolean {
    const wasSpent = this.isClickSpent;
    this.forgetClick();
    return wasSpent;
  }

  /** Begins a drag, unless another pointer has one. */
  press({ id, x }: ChartPointer, value: number): void {
    if (this.held && this.held.id !== id) return;
    this.held = new Press(id, x, value);
  }

  /**
   * Follows the pointer of the drag. A second button held with the main one drops it, and the click a browser may then
   * make is the drag's.
   *
   * @returns whether a span is being marked, and so no pointer reads.
   */
  move({ id, x, buttons = 0 }: ChartPointer, value: number): boolean {
    const press = this.held;
    if (!press) return false;
    if (press.id === id) {
      press.follow(x, value);
      if ((buttons & ~MAIN_BUTTON) !== 0) {
        press.isDropped = true;
        this.isClickSpent ||= press.isMarking;
      }
    }
    return press.span !== undefined;
  }

  /** @returns what letting go here chooses, if anything. */
  release(pointer: ChartPointer, value: number): ChartSpan | undefined {
    const press = this.held;
    if (!press || press.id !== pointer.id) return undefined;
    this.move(pointer, value);
    this.held = undefined;
    this.isClickSpent = press.isMarking;
    return press.isWide ? press.span : undefined;
  }

  /** The pointer was taken away: no release and no click will come. */
  cancel(id: number): void {
    if (this.held?.id === id) this.held = undefined;
  }

  /** Given up with the button still down, whose release is still the drag's. */
  drop(): void {
    if (this.held) this.held.isDropped = true;
  }

  /** Drops the drag once where it began is not drawn, or with nothing given to draw it on. */
  keepWithin(domain: readonly [number, number] | undefined): void {
    const start = this.held?.start;
    if (start !== undefined && !(domain && start >= domain[0] && start <= domain[1])) this.drop();
  }

  get marked(): ChartSpan | undefined {
    return this.held?.span;
  }
}
