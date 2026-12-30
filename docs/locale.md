# Locale-aware values

Use this to show numbers and dates in the reader's language. Import `CellFormatter` and `ResultBuffer` from `@massivedatascope/loom-front/arrow`.

The playground has no section for this.

By default the grid shows each value as its exact text. For numbers and dates to follow the reader's language, the
product creates the `CellFormatter` with its `locale` (a BCP 47 tag) and, optionally, a `timeZone` (an IANA zone),
and hands it to the `ResultBuffer`:

<!-- readme-locale-example:start -->

```ts
import { CellFormatter, ResultBuffer } from "@massivedatascope/loom-front/arrow";

const locale = "es-ES";
const timeZone = "Europe/Madrid";

export const buffer = new ResultBuffer({ formatter: new CellFormatter({ locale, timeZone }) });
```

<!-- readme-locale-example:end -->

This block is `tests/docs/readme-locale-example.ts`, which `tests/docs/readme-locale-example.test.ts` runs and
checks.

- **What changes.** Only how numbers, dates and timestamps look. Text, booleans, binary, lists and structs (and
  whatever they contain), time of day, durations and intervals are shown as before.
- **Numbers are not grouped.** `1234567` reads `1234567` in every language: a results grid shows identifiers and
  years, not amounts. No number loses digits. A decimal shows its type's scale (`10,50` in `es-ES`). A number that `Intl`
  cannot render without rounding (more than 100 fraction digits) is shown as its exact text.
- **Dates** use the language's medium style (in `es-ES`, `1 jul 2026`; with a time, `1 jul 2026, 12:00:00`). A calendar date
  never shifts to another day. A timestamp whose type carries a time zone is an instant and is shown in `timeZone`,
  or in UTC when there is no `timeZone`. A timestamp without a zone and a date in milliseconds are shown as stored.
  The output never depends on the machine's time zone.
- **Copy, CSV and the grid's detail are exact.** `fullText()` always returns the locale-independent text (`1234.5`,
  ISO 8601 in UTC), whether or not the cell is truncated.
- **Charts.** What a chart says of a row is written as its source writes the cell. The numbers and instants of its
  axes are written by the chart's `formatNumber` and `formatTime` labels: give both the same zone (see
  [Charts](charts.md)).
- **Errors.** An invalid `locale` or `timeZone` throws a `RangeError` on construction, and the message names
  which one.
- **Cost.** The `Intl` formatters are built once (decimals, once per scale), not per cell.

This does not translate any text: text still arrives through injected labels, as everywhere else in the library.
Formatting counts and sizes ("1,234 rows", "2.5 MB") is left to the product.
