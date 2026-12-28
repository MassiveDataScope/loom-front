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

/** Something heard from the page, listened to only while somebody wants to be told. */
class PageSignal {
  readonly #listeners = new Listeners();
  readonly #listen: (tell: () => void) => () => void;
  #stop: (() => void) | null = null;

  /** @param listen - Starts listening to the page, and returns the function that stops it. */
  constructor(listen: (tell: () => void) => () => void) {
    this.#listen = listen;
  }

  add(listener: () => void): () => void {
    this.#stop ??= this.#listen(() => this.#listeners.tell());
    const leave = this.#listeners.add(listener);
    return () => {
      leave();
      if (this.#listeners.size > 0) return;
      this.#stop?.();
      this.#stop = null;
    };
  }
}

/**
 * `PersonActivity` over a page's events. It reads nothing of an event but whether the browser itself made it, and
 * keeps nothing. It listens only while somebody is listening to it.
 */
export class WebPersonActivity implements PersonActivity {
  readonly #page: BrowserPage | undefined;
  readonly #activity = new PageSignal((tell) => this.#listenForActivity(tell));
  readonly #returns = new PageSignal((tell) => this.#listenForReturns(tell));

  /** @param page - The browser's own window and document unless given. */
  constructor(page?: BrowserPage) {
    this.#page = page;
  }

  onActivity(listener: () => void): () => void {
    return this.#activity.add(listener);
  }

  onReturn(listener: () => void): () => void {
    return this.#returns.add(listener);
  }

  get isVisible(): boolean {
    return this.#browser().document.visibilityState === "visible";
  }

  #browser(): BrowserPage {
    return this.#page ?? { window, document };
  }

  #listenForActivity(tell: () => void): () => void {
    const { window: view } = this.#browser();
    const heard = (event: Event) => {
      if (event.isTrusted) tell();
    };
    for (const type of ACTIVITY_EVENTS) view.addEventListener(type, heard, LISTENING);
    return () => {
      for (const type of ACTIVITY_EVENTS) view.removeEventListener(type, heard, LISTENING);
    };
  }

  #listenForReturns(tell: () => void): () => void {
    const { window: view, document: page } = this.#browser();
    const heard = () => {
      if (this.isVisible) tell();
    };
    for (const type of WINDOW_RETURN_EVENTS) view.addEventListener(type, heard);
    page.addEventListener("visibilitychange", heard);
    return () => {
      for (const type of WINDOW_RETURN_EVENTS) view.removeEventListener(type, heard);
      page.removeEventListener("visibilitychange", heard);
    };
  }
}
