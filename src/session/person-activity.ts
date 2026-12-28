/**
 * What the browser says about the person: that they did something, never what or where.
 *
 * Contract:
 * - `onActivity` calls its listener, with no arguments, when the person does something. What a program does is not
 *   activity, and neither is coming back to the page.
 * - `onReturn` calls its listener, with no arguments, when the person comes back to the page.
 * - A listener that throws does not stop the others.
 * - `isVisible` says whether the page can be seen now.
 */
export interface PersonActivity {
  /** @returns The function that stops the calls. */
  onActivity(listener: () => void): () => void;
  /** @returns The function that stops the calls. */
  onReturn(listener: () => void): () => void;
  readonly isVisible: boolean;
}
