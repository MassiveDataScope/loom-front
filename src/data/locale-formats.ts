/** `Intl` rounds past this many fraction digits (its maximum). */
const MAX_FRACTION_DIGITS = 100;
const NUMBER_OPTIONS = { useGrouping: false, maximumFractionDigits: MAX_FRACTION_DIGITS } as const;
const DATE_OPTIONS = { dateStyle: "medium" } as const;
const TIME_OPTIONS = { timeStyle: "medium" } as const;

/**
 * How one locale writes numbers, dates and times. The `Intl` formatters are built once, except the decimal ones:
 * one per scale from 1 to 100, on first use.
 */
export class LocaleFormats {
  private readonly decimalFormats = new Map<number, Intl.NumberFormat>();

  private constructor(
    private readonly locale: string,
    private readonly numberFormat: Intl.NumberFormat,
    private readonly dayFormat: Intl.DateTimeFormat,
    private readonly instantFormat: Intl.DateTimeFormat,
    private readonly wallClockFormat: Intl.DateTimeFormat,
  ) {}

  /**
   * The formats of `locale`, or `undefined` without one. A `timeZone` is checked even then.
   *
   * @throws RangeError when `locale` or `timeZone` is not valid; with both wrong it names the locale.
   */
  static from(locale: string | undefined, timeZone: string | undefined): LocaleFormats | undefined {
    if (locale === undefined) {
      if (timeZone !== undefined) {
        LocaleFormats.buildOrThrow("time zone", timeZone, () => new Intl.DateTimeFormat(undefined, { timeZone }));
      }
      return undefined;
    }
    const zone = timeZone ?? "UTC";
    const dateTime = { ...DATE_OPTIONS, ...TIME_OPTIONS };
    const day = LocaleFormats.buildOrThrow(
      "locale",
      locale,
      () => new Intl.DateTimeFormat(locale, { ...DATE_OPTIONS, timeZone: "UTC" }),
    );
    const instant = LocaleFormats.buildOrThrow(
      "time zone",
      zone,
      () => new Intl.DateTimeFormat(locale, { ...dateTime, timeZone: zone }),
    );
    const wallClock = zone === "UTC" ? instant : new Intl.DateTimeFormat(locale, { ...dateTime, timeZone: "UTC" });
    return new LocaleFormats(locale, new Intl.NumberFormat(locale, NUMBER_OPTIONS), day, instant, wallClock);
  }

  /** A number from its exact text; the exact text itself when `Intl` would round it. */
  number(exactText: string): string {
    return this.formatted(this.numberFormat, exactText);
  }

  /** A decimal from its exact text, always with the fraction digits of its scale. */
  decimal(exactText: string, scale: number): string {
    if (scale <= 0) return this.number(exactText);
    if (scale > MAX_FRACTION_DIGITS) return exactText;
    let format = this.decimalFormats.get(scale);
    if (!format) {
      format = new Intl.NumberFormat(this.locale, { ...NUMBER_OPTIONS, minimumFractionDigits: scale });
      this.decimalFormats.set(scale, format);
    }
    return this.formatted(format, exactText);
  }

  /** A calendar date, from its UTC midnight. It has no zone, so it never changes day. */
  day(milliseconds: number): string {
    return this.dayFormat.format(milliseconds);
  }

  /** An instant, in the requested zone. */
  instant(milliseconds: number): string {
    return this.instantFormat.format(milliseconds);
  }

  /** A wall-clock reading, shown as stored. */
  wallClock(milliseconds: number): string {
    return this.wallClockFormat.format(milliseconds);
  }

  /** `Intl` reads the string exactly (MDN), so no digit passes through a double. */
  private formatted(format: Intl.NumberFormat, exactText: string): string {
    if (this.hasTooManyFractionDigits(exactText)) return exactText;
    return format.format(exactText as unknown as number);
  }

  private hasTooManyFractionDigits(exactText: string): boolean {
    const match = /^-?\d+(?:\.(\d+))?e-(\d+)$/.exec(exactText);
    if (!match) return false;
    return (match[1]?.length ?? 0) + Number(match[2]) > MAX_FRACTION_DIGITS;
  }

  private static buildOrThrow<T>(what: "locale" | "time zone", value: string, build: () => T): T {
    try {
      return build();
    } catch (error) {
      throw new RangeError(`Invalid ${what}: ${JSON.stringify(value)}`, { cause: error });
    }
  }
}
