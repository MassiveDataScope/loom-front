/**
 * Of what is asked of a session, only the newest decides: asking anew cancels what was under way, which also tells
 * it that it was overtaken.
 */
export class LatestIntention {
  private controller = new AbortController();
  private newest: Promise<void> = Promise.resolve();

  /** Aborts once something newer is asked. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** The newest reading, to answer those it overtook; already done when what overtook them was no reading. */
  get answer(): Promise<void> {
    return this.newest;
  }

  supersede(): void {
    this.controller.abort();
    this.controller = new AbortController();
    this.newest = Promise.resolve();
  }

  /** Overtakes what was under way with a reading, whose `overtaken` signal aborts when the next one comes. */
  read(reading: (overtaken: AbortSignal) => Promise<void>): Promise<void> {
    this.supersede();
    this.newest = reading(this.controller.signal);
    return this.newest;
  }
}
