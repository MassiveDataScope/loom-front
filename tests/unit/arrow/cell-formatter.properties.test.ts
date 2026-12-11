import { DateDay, Int64, vectorFromArray } from "apache-arrow";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CellFormatter } from "../../../src/arrow";

const RUNS = { numRuns: 200 };
const LOCALES = ["es-ES", "en-US", "ja-JP", "ar-EG", "hi-IN"] as const;
const ZONES = ["UTC", "Europe/Madrid", "America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago"] as const;
const INT64 = fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n });
const DAY = fc.integer({ min: Date.UTC(1900, 0, 1), max: Date.UTC(2100, 11, 31) }).map((time) => {
  const date = new Date(time);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
});

/** Guarantees of the README's "Locale-aware values" that must hold for any value, not only the ones written down. */
describe("CellFormatter properties", () => {
  it("never loses a digit of a 64-bit integer, in any locale", () => {
    fc.assert(
      fc.property(INT64, fc.constantFrom(...LOCALES), (value, locale) => {
        const cell = new CellFormatter({ locale }).format(vectorFromArray([value], new Int64()), 0);
        const localDigits = [...new Intl.NumberFormat(locale, { useGrouping: false }).format(9876543210)];
        const digits = [...cell.text]
          .map((character) => localDigits.indexOf(character))
          .filter((position) => position >= 0)
          .map((position) => 9 - position)
          .join("");

        expect(digits).toBe((value < 0n ? -value : value).toString());
      }),
      RUNS,
    );
  });

  it("keeps the exact text of a 64-bit integer whatever the locale", () => {
    fc.assert(
      fc.property(INT64, fc.constantFrom(...LOCALES), (value, locale) => {
        const cell = new CellFormatter({ locale }).format(vectorFromArray([value], new Int64()), 0);

        expect(cell.fullText()).toBe(value.toString());
      }),
      RUNS,
    );
  });

  it("never moves a calendar date to another day, whatever the zone", () => {
    fc.assert(
      fc.property(DAY, fc.constantFrom(...ZONES), (day, timeZone) => {
        const vector = vectorFromArray([day], new DateDay());
        const inZone = new CellFormatter({ locale: "en-US", timeZone }).format(vector, 0);
        const inUtc = new CellFormatter({ locale: "en-US", timeZone: "UTC" }).format(vector, 0);

        expect(inZone.text).toBe(inUtc.text);
        expect(inZone.fullText()).toBe(day.toISOString().slice(0, 10));
      }),
      RUNS,
    );
  });
});
