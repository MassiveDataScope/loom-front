/** From the longest unit to the shortest, in milliseconds. */
const UNITS = [
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["min", 60_000],
  ["s", 1000],
] as const;

/** A length of time as people say it, with its two longest units: `1 h 5 min`. */
export class Duration {
  static text(milliseconds: number): string {
    const longest = UNITS.findIndex(([, size]) => milliseconds >= size);
    if (longest < 0) return `${Math.round(milliseconds)} ms`;
    let rest = milliseconds;
    return UNITS.slice(longest, longest + 2)
      .map(([unit, size]) => {
        const count = Math.floor(rest / size);
        rest -= count * size;
        return count === 0 ? undefined : `${count} ${unit}`;
      })
      .filter(Boolean)
      .join(" ");
  }
}
