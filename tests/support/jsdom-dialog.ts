/**
 * jsdom has no modal `<dialog>`. Moving the `open` attribute in step is enough here; the browser specs check the top
 * layer, the focus trap and the inert page.
 */
export class JsdomDialog {
  static install(): void {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  }
}
