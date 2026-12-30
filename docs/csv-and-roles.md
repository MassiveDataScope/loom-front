# CSV download and roles

Use this to download rows as a file and to show actions by role. Import `CsvButton` from `@massivedatascope/loom-front/grid`; `Can` from `@massivedatascope/loom-front/react`; and `CsvDocument` from `@massivedatascope/loom-front/data`.

See it in the playground: run `npm run playground` and open `#csv`.

`CsvButton` (`grid`) downloads the rows of the same `TabularSource` the grid reads. `Can` (`react`) shows its children
to an account that holds a role. **`Can` hides, it does not protect; the server decides.**

<!-- readme-csv-example:start -->

```tsx
import type { SessionAccount } from "@massivedatascope/loom-front/core";
import { JsonTable } from "@massivedatascope/loom-front/data";
import { CsvButton } from "@massivedatascope/loom-front/grid";
import { Can } from "@massivedatascope/loom-front/react";

const parts = new JsonTable({
  columns: [
    { name: "part", type: "utf8" },
    { name: "stock", type: "int64" },
  ],
});
parts.open();
parts.append([
  { part: "Axle", stock: 4 },
  { part: "=Bolt", stock: -5 },
]);
parts.close("complete");

export function Export({ account }: { readonly account: SessionAccount | undefined }) {
  return (
    <Can account={account} role={["editor", "auditor"]} fallback={<p>Ask for access to download.</p>}>
      <CsvButton source={parts} fileName="parts" />
    </Can>
  );
}
```

<!-- readme-csv-example:end -->

- Each value is its exact, whole text with a decimal point, not the shortened or localized one. A null is an empty
  field and an empty text is `""`. Commas, CRLF and quoting follow RFC 4180; `options` takes `separator` (`,`, `;` or
  a tab) and `hasByteOrderMark` (on by default, for Excel).
- A text cell or a header that starts with `=`, `+`, `-`, `@`, a tab or a line break is written quoted behind an
  apostrophe, so that a spreadsheet does not run it as a formula. That apostrophe changes the text for a program that
  reads the file. Numbers are not touched: `-5` stays `-5`.
- When the rows are not the whole answer (still arriving, cut short, out of memory, failed, cancelled, or a live table that has let go of its first ones) the button says
  so before being pressed, and still downloads them. Without `status` it goes by what the source says, which cannot know that the server cut the answer short: pass `status` for a query with a row limit.
- `fileName` is used as it is, with `.csv` added when it is missing. Without React, `CsvDocument.of(source).toBlob()`
  (`data`) is the same file.
- `Can` takes one role or several, of which any one is enough, and a `fallback`. There is no role hierarchy; for the
  question alone, read `account.roles`.

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`CsvButton`, `DEFAULT_CSV_BUTTON_LABELS`:

<!-- DEFAULT_CSV_BUTTON_LABELS:start -->

| Key        | Default                                          |
| ---------- | ------------------------------------------------ |
| `download` | `Download CSV`                                   |
| `partial`  | `Partial data: the file is not the whole answer` |

<!-- DEFAULT_CSV_BUTTON_LABELS:end -->
