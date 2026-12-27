import { Listeners } from "../core/listeners.js";
import type { PersonActivity } from "./person-activity.js";

/** The parts of the browser that are listened to. */
export interface BrowserPage {
  readonly window: Pick<Window, "addEventListener" | "removeEventListener">;
  readonly document: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
}

// No `scroll`: a page that scrolls itself, as a live table following its newest rows does, fires trusted ones too.
const ACTIVITY_EVENTS = ["keydown", "pointerdown", "pointermove", "wheel", "touchstart"] as const;
const WINDOW_RETURN_EVENTS = ["focus", "pageshow"] as const;
/** Passive, so nothing is delayed; on the way down, so a handler that stops an event does not hide the person. */
const LISTENING = { capture: true, passive: true } as const;

/**
 * `PersonActivity` over a page's events. It reads nothing of an event but whether the browser itself made it, and
 * keeps nothing. It listens only while somebody is listening to it.
 */
export class WebPersonActivity implements PersonActivity {
  readonly #page: BrowserPage | undefined;
  readonly #activity = new Listeners();
  readonly #returns = new Listeners();
  #stopActivity: (() => void) | null = null;
  #stopReturns: (() => void) | null = null;

  /** @param page - The browser's own window and document unless given. */
  constructor(page?: BrowserPage) {
    this.#page = page;
  }

  onActivity(listener: () => void): () => void {
    this.#stopActivity ??= this.#listenForActivity();
    const leave = this.#activity.add(listener);
    return () => {
      leave();
      if (this.#activity.size > 0) return;
      this.#stopActivity?.();
      this.#stopActivity = null;
    };
  }

  onReturn(listener: () => void): () => void {
    this.#stopReturns ??= this.#listenForReturns();
    const leave = this.#returns.add(listener);
    return () => {
      leave();
      if (this.#returns.size > 0) return;
      this.#stopReturns?.();
      this.#stopReturns = null;
    };
  }

  get isVisible(): boolean {
    return this.#browser().document.visibilityState === "visible";
  }

  #browser(): BrowserPage {
    return this.#page ?? { window, document };
  }

  #listenForActivity(): () => void {
    const { window: view } = this.#browser();
    const heard = (event: Event) => {
      if (event.isTrusted) this.#activity.tell();
    };
    for (const type of ACTIVITY_EVENTS) view.addEventListener(type, heard, LISTENING);
    return () => {
      for (const type of ACTIVITY_EVENTS) view.removeEventListener(type, heard, LISTENING);
    };
  }

  #listenForReturns(): () => void {
    const { window: view, document: page } = this.#browser();
    const heard = () => {
      if (this.isVisible) this.#returns.tell();
    };
    for (const type of WINDOW_RETURN_EVENTS) view.addEventListener(type, heard);
    page.addEventListener("visibilitychange", heard);
    return () => {
      for (const type of WINDOW_RETURN_EVENTS) view.removeEventListener(type, heard);
      page.removeEventListener("visibilitychange", heard);
    };
  }
}
