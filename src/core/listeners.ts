/** Those to be told of a change: each one once, in the order they came. */
export class Listeners<Listener extends () => void = () => void> {
  private readonly members = new Set<Listener>();

  /** @returns The function that stops the calls. */
  add(listener: Listener): () => void {
    this.members.add(listener);
    return () => {
      this.members.delete(listener);
    };
  }

  /** @param deliver - How each one is called: a plain call unless given. */
  notify(deliver: (listener: Listener) => void = (listener) => listener()): void {
    // A copy: a listener may add or remove others while it is told.
    for (const listener of [...this.members]) deliver(listener);
  }

  get size(): number {
    return this.members.size;
  }

  /** Calls each one; one that throws is reported and does not stop the others. */
  tell(this: Listeners): void {
    this.notify((listener) => {
      try {
        listener();
      } catch (error) {
        // Node has no `reportError`.
        (globalThis.reportError ?? console.error)(error);
      }
    });
  }

  clear(): void {
    this.members.clear();
  }
}
