const CONTROLS = 'input:not([type="hidden"]), select, textarea, [role="radiogroup"]';

/** Where the focus can go inside a form. A group of options takes it in the chosen one, or in the first. */
export class FormFocus {
  constructor(private readonly root: ParentNode) {}

  /**
   * The first field marked invalid, in page order, or else the notice of what no field takes.
   *
   * @returns whether anything took the focus.
   */
  toFirstError(): boolean {
    const invalid = this.root.querySelectorAll('[aria-invalid="true"]');
    return this.take([...invalid, ...this.root.querySelectorAll("[data-unplaced]")]);
  }

  /** @returns whether a field took the focus. */
  toFirstField(): boolean {
    return this.take([...this.root.querySelectorAll(CONTROLS)]);
  }

  private take(candidates: readonly Element[]): boolean {
    return candidates.some((candidate) => {
      const target = FormFocus.targetOf(candidate);
      // A disabled or hidden element refuses the focus without saying so: only the document knows who has it.
      target.focus();
      return target.ownerDocument.activeElement === target;
    });
  }

  private static targetOf(element: Element): HTMLElement {
    const isGroup = element.getAttribute("role") === "radiogroup";
    const option = isGroup ? (element.querySelector("input:checked") ?? element.querySelector("input")) : null;
    return (option ?? element) as HTMLElement;
  }
}
