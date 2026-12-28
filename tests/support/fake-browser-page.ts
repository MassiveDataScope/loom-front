import type { BrowserPage } from "../../src/session/web-person-activity";

interface Listening {
  readonly target: string;
  readonly type: string;
  readonly listener: (event: Event) => void;
  readonly options: unknown;
}

/** The window and document of a page, whose events a test can mark as the browser's own. */
export class FakeBrowserPage implements BrowserPage {
  private listening: Listening[] = [];
  visibilityState: DocumentVisibilityState = "visible";
  readonly window = this.target("window") as unknown as BrowserPage["window"];
  readonly document: BrowserPage["document"];

  constructor() {
    const document = this.target("document");
    Object.defineProperty(document, "visibilityState", { get: () => this.visibilityState });
    this.document = document as unknown as BrowserPage["document"];
  }

  /** @param isTrusted - `false` for an event a script made. */
  emit(target: "window" | "document", type: string, isTrusted = true): void {
    for (const entry of [...this.listening]) {
      if (entry.target === target && entry.type === type) entry.listener({ type, isTrusted } as Event);
    }
  }

  /** What is listened to, as `target type`, with the options given. */
  get listened(): { readonly what: string; readonly options: unknown }[] {
    return this.listening.map(({ target, type, options }) => ({ what: `${target} ${type}`, options }));
  }

  private target(name: string) {
    return {
      addEventListener: (type: string, listener: (event: Event) => void, options?: unknown) => {
        this.listening.push({ target: name, type, listener, options });
      },
      removeEventListener: (type: string, listener: (event: Event) => void) => {
        this.listening = this.listening.filter(
          (entry) => entry.target !== name || entry.type !== type || entry.listener !== listener,
        );
      },
    };
  }
}
