/** What takes a click or a key for itself inside a cell. */
const CONTROLS =
  "a[href],button,input,select,textarea,label,summary,[contenteditable],[tabindex],[role=button],[role=link]";

/** The data rows of one table as the page has them. A data row is a `tr` with `data-key`. */
export class TableRows {
  constructor(private readonly table: HTMLTableElement) {}

  find(key: string): HTMLTableRowElement | undefined {
    return [...this.table.tBodies].flatMap((body) => [...body.rows]).find((row) => row.dataset.key === key);
  }

  /** The key of the row of this table an element is, or is in. */
  keyOf(element: EventTarget | null): string | undefined {
    return this.containing(element)?.dataset.key;
  }

  /** The row of this table an event was born in, unless a control inside one of its cells owns it. */
  owning(target: EventTarget): HTMLTableRowElement | undefined {
    const row = this.containing(target);
    if (!row || !(target instanceof Element)) return undefined;
    const control = target.closest(CONTROLS);
    return control !== row && row.contains(control) ? undefined : row;
  }

  private containing(element: EventTarget | null): HTMLTableRowElement | undefined {
    if (!(element instanceof Element)) return undefined;
    const row = element.closest<HTMLTableRowElement>("tr[data-key]");
    return row?.closest("table") === this.table ? row : undefined;
  }

  /**
   * Focuses a row and brings it into view.
   *
   * @returns Whether the table has it.
   */
  focus(key: string): boolean {
    const row = this.find(key);
    if (!row) return false;
    row.focus({ preventScroll: true });
    this.reveal(row);
    return true;
  }

  /** Scrolls a row into view by as little as it takes, clear of a header that stays at the top. */
  reveal(row: HTMLTableRowElement): void {
    row.style.scrollMarginBlockStart = `${this.table.tHead?.offsetHeight ?? 0}px`;
    // Optional: a DOM without layout, such as jsdom in a consumer's tests, has no `scrollIntoView`.
    row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
}
