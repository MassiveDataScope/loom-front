import type { NoticeTone } from "../core/index.js";

const ROUND_OUTLINE = "M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 0 0 0-12.5z";

/** The icon of an error, apart so that a product with a form and no notices downloads this one alone. */
export const ERROR_ICON = `${ROUND_OUTLINE}M6 6l4 4M10 6l-4 4`;

/** The icon the notice region draws beside each tone, as path data for `Icon`. */
export const DEFAULT_NOTICE_ICONS: Readonly<Record<NoticeTone, string>> = {
  info: `${ROUND_OUTLINE}M8 7.25v3.5M8 5.1v.1`,
  success: `${ROUND_OUTLINE}M5.25 8.25l1.9 1.9l3.6-4`,
  warning: "M8 2.25l6.25 11H1.75zM8 6.5v3M8 11.4v.1",
  error: ERROR_ICON,
};

/** The icon of the button that closes a notice. */
export const NOTICE_CLOSE_ICON = "M4 4l8 8M12 4l-8 8";
