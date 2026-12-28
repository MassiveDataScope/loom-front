/**
 * A signal that aborts with the first of several, with that one's reason, until it is released.
 *
 * In place of `AbortSignal.any`, whose result engines may collect while work still depends on it: the abort then
 * never arrives. Here each source holds the link for as long as it is not released.
 */
export class LinkedAbort {
  private readonly controller = new AbortController();
  private readonly links: readonly (readonly [AbortSignal, () => void])[];

  constructor(sources: readonly AbortSignal[]) {
    this.links = sources.map((source) => [source, () => this.follow(source)] as const);
    for (const [source, follow] of this.links) {
      if (source.aborted) follow();
      else source.addEventListener("abort", follow, { once: true });
    }
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** Lets go of the sources: once the work is over, so that a long-lived one does not gather links. */
  release(): void {
    for (const [source, follow] of this.links) source.removeEventListener("abort", follow);
  }

  private follow(source: AbortSignal): void {
    this.controller.abort(source.reason);
    this.release();
  }
}
