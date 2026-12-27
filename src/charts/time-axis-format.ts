const SECOND = 1000;
const DAY = 86_400 * SECOND;

const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

/** From the finest grain to the coarsest: each serves the spans up to its length. */
const GRAINS: readonly { readonly upTo: number; readonly parts: Intl.DateTimeFormatOptions }[] = [
  { upTo: 10 * SECOND, parts: { ...CLOCK, second: "2-digit", fractionalSecondDigits: 1 } },
  { upTo: 300 * SECOND, parts: { ...CLOCK, second: "2-digit" } },
  { upTo: 1.5 * DAY, parts: CLOCK },
  { upTo: 14 * DAY, parts: { ...DATE, ...CLOCK } },
  { upTo: 180 * DAY, parts: DATE },
  { upTo: 2200 * DAY, parts: { month: "short", year: "numeric" } },
  { upTo: Number.POSITIVE_INFINITY, parts: { year: "numeric" } },
];

/** How an instant reads on a time axis: in UTC, in the reader's language, as fine as the axis is short. */
export class TimeAxisFormat {
  private readonly formatter: Intl.DateTimeFormat;

  /**
   * @param span - Milliseconds from one end of the axis to the other.
   * @param locale - The reader's own when absent.
   */
  constructor(span: number, locale?: string) {
    const { parts } = GRAINS.find(({ upTo }) => span <= upTo) ?? GRAINS.at(-1)!;
    this.formatter = new Intl.DateTimeFormat(locale, { ...parts, timeZone: "UTC" });
  }

  /** What writes the instants of an axis: `formatTime` when the labels bring one, otherwise as fine as `span` asks. */
  static of([from, to]: readonly [number, number], formatTime?: (value: Date) => string): (value: Date) => string {
    return formatTime ?? new TimeAxisFormat(to - from).format;
  }

  readonly format = (instant: Date): string => this.formatter.format(instant);
}
