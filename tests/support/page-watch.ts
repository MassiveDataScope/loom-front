/**
 * Watches every node that enters or leaves the page, so a test can tell what was drawn only for an instant and
 * taken away before it could look.
 */
export class PageWatch {
  private readonly texts: string[] = [];
  private readonly observer = new MutationObserver((changes) => this.keep(changes));

  constructor() {
    this.observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  }

  /** Stops watching. @returns The text of every node that entered or left the page meanwhile. */
  stop(): string {
    this.keep(this.observer.takeRecords());
    this.observer.disconnect();
    return this.texts.join("\n");
  }

  private keep(changes: readonly MutationRecord[]): void {
    // A node that was drawn and removed at once still carries its text among the removed ones.
    for (const { addedNodes, removedNodes } of changes) {
      for (const node of [...addedNodes, ...removedNodes]) this.texts.push(node.textContent ?? "");
    }
  }
}
