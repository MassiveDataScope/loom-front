const REMEMBERED_IDS = 1_000;

/** The last 1,000 event ids seen, so that an event sent again is told apart. */
export class RecentEventIds {
  private readonly ids = new Set<string>();

  /** @returns Whether the id is new among those remembered. */
  remember(id: string): boolean {
    if (this.ids.has(id)) return false;
    this.ids.add(id);
    const [oldest] = this.ids;
    if (this.ids.size > REMEMBERED_IDS && oldest !== undefined) this.ids.delete(oldest);
    return true;
  }
}
