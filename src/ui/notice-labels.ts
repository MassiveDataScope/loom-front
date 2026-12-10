import type { NoticeTone } from "../core/index.js";

/** The words the notice region says itself. The text of a notice is never here: it is the product's. */
export interface NoticeLabels {
  /** Accessible name of the landmark that holds the notices. */
  readonly region: string;
  readonly close: string;
  /** The name of each tone, shown to assistive technology and read at the start of an announcement. */
  readonly tones: Readonly<Record<NoticeTone, string>>;
  /**
   * The text assistive technology reads for a notice, in the word order and punctuation of the person's language.
   *
   * @param toneLabel - The name of the notice's tone, from `tones`.
   */
  announce(toneLabel: string, title: string, detail?: string): string;
}

export const DEFAULT_NOTICE_LABELS: NoticeLabels = {
  region: "Notifications",
  close: "Close",
  tones: { info: "Info", success: "Success", warning: "Warning", error: "Error" },
  announce: (toneLabel, title, detail) =>
    detail === undefined ? `${toneLabel}: ${title}` : `${toneLabel}: ${title}. ${detail}`,
};
