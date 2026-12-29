/**
 * jsdom has no `popover`. This double only shows and hides, and tells with `beforetoggle` as the browser does.
 * The top layer, light dismiss, Escape as a close request and the invoker relation are the browser specs' to check.
 */
export class JsdomPopover {
  private static readonly open = new WeakSet<Element>();

  static install(): void {
    HTMLElement.prototype.hidePopover ??= function (this: HTMLElement) {
      JsdomPopover.turn(this, false);
    };
    HTMLElement.prototype.togglePopover ??= function (this: HTMLElement, force?: boolean) {
      const isOpening = force ?? !JsdomPopover.isOpen(this);
      JsdomPopover.turn(this, isOpening);
      return isOpening;
    } as HTMLElement["togglePopover"];
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }

  static isOpen(element: Element): boolean {
    return JsdomPopover.open.has(element);
  }

  private static turn(element: HTMLElement, isOpening: boolean): void {
    if (JsdomPopover.isOpen(element) === isOpening) return;
    const states = { oldState: isOpening ? "closed" : "open", newState: isOpening ? "open" : "closed" };
    element.dispatchEvent(Object.assign(new Event("beforetoggle"), states));
    if (isOpening) JsdomPopover.open.add(element);
    else JsdomPopover.open.delete(element);
    // jsdom's own style sheet hides every popover, and nothing inside a hidden one takes the focus.
    element.style.display = isOpening ? "block" : "";
  }
}
