/** The latest snapshot of something: frozen, and the same object for as long as its fields say the same. */
export class KeptSnapshot<Snapshot extends object> {
  private current: Snapshot;

  constructor(initial: Snapshot) {
    this.current = Object.freeze(initial);
  }

  get value(): Snapshot {
    return this.current;
  }

  /** @returns Whether any field changed; `next` is dropped when none did. */
  replace(next: Snapshot): boolean {
    const keys = Object.keys(next) as (keyof Snapshot)[];
    if (keys.every((key) => next[key] === this.current[key])) return false;
    this.current = Object.freeze(next);
    return true;
  }
}
