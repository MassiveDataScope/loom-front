/** Those to be told of a change: each one once, in the order they came. */
export class Listeners<Args extends unknown[] = []> {
  private readonly members = new Set<(...args: Args) => void>();

  /** @param report - Told what a listener threw: `reportError`, or the console, unless given. */
  constructor(
    // Node has no `reportError`.
    private readonly report: (error: unknown) => void = (error) => (globalThis.reportError ?? console.error)(error),
  ) {}

  /** @returns The function that stops the calls. */
  add(listener: (...args: Args) => void): () => void {
    this.members.add(listener);
    return () => {
      this.members.delete(listener);
    };
  }

  get size(): number {
    return this.members.size;
  }

  /** Calls each one; one that throws is reported and does not stop the others. */
  tell(...args: Args): void {
    // A copy: a listener may add or remove others while it is told.
    for (const listener of [...this.members]) {
      try {
        listener(...args);
      } catch (error) {
        this.report(error);
      }
    }
  }

  clear(): void {
    this.members.clear();
  }
}
