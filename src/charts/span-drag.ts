import type { ChartPointer } from "./chart-model.js";
import type { ChartSpan } from "./chart-span.js";

/** Pixels across under which a press and release is a click. */
const CLICK_REACH = 4;
/** The main button among those a pointer event says are held. */
const MAIN_BUTTON = 1;

/** The press a drag began with and where its pointer is now, in pixels and in the values of x. */
interface Press {
  readonly id: number | undefined;
  readonly startPixel: number;
  readonly start: number;
  endPixel: number;
  end: number;
  /** Whether it ever went far enough not to be a click. */
  isMarking: boolean;
  /** Dropped while the button is still down: it marks and chooses nothing more. */
  isDropped: boolean;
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
    this.held = { id, startPixel: x, start: value, endPixel: x, end: value, isMarking: false, isDropped: false };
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
      press.endPixel = x;
      press.end = value;
      press.isMarking ||= Math.abs(x - press.startPixel) >= CLICK_REACH;
      if ((buttons & ~MAIN_BUTTON) !== 0) {
        press.isDropped = true;
        this.isClickSpent ||= press.isMarking;
      }
    }
    return press.isMarking && !press.isDropped;
  }

  /** @returns what letting go here chooses, if anything. */
  release(pointer: ChartPointer, value: number): ChartSpan | undefined {
    const press = this.held;
    if (!press || press.id !== pointer.id) return undefined;
    this.move(pointer, value);
    this.held = undefined;
    this.isClickSpent = press.isMarking;
    const isWide = Math.abs(press.endPixel - press.startPixel) >= CLICK_REACH && press.start !== press.end;
    return !press.isDropped && press.isMarking && isWide ? SpanDrag.between(press) : undefined;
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
    const press = this.held;
    return press?.isMarking && !press.isDropped ? SpanDrag.between(press) : undefined;
  }

  private static between({ start, end }: Press): ChartSpan {
    return { from: Math.min(start, end), to: Math.max(start, end) };
  }
}
