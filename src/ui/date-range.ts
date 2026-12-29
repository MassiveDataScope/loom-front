/** The two ends of a period, each `YYYY-MM-DD` or `""`. */
export interface Period {
  readonly from: string;
  readonly to: string;
}

/**
 * A period within its limits. Days are compared as texts, which order as the days do, so no time zone takes part.
 */
export class DateRange {
  constructor(
    private readonly period: Period,
    private readonly min?: string,
    private readonly max?: string,
  ) {}

  /** A start after the end; an open end inverts nothing. */
  get isInverted(): boolean {
    const { from, to } = this.period;
    return from !== "" && to !== "" && from > to;
  }

  get fromBounds() {
    return { min: this.min, max: DateRange.sorted(this.period.to, this.max)[0] };
  }

  get toBounds() {
    return { min: DateRange.sorted(this.period.from, this.min).at(-1), max: this.max };
  }

  private static sorted(...days: readonly (string | undefined)[]): string[] {
    const given = days.filter((day): day is string => Boolean(day));
    return given.sort((one, other) => Number(one > other) - Number(one < other));
  }
}
