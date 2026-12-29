/** What a screen reader reads after a control's name. */
export class DescribedText {
  /** The texts of the elements `aria-describedby` points at, in its order. */
  static of(element: Element): string {
    const ids = element.getAttribute("aria-describedby")?.split(" ") ?? [];
    return ids.map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "").join(" ");
  }
}
