# Rows from JSON or Arrow

Use this to give a grid its rows, and to read the status of an Arrow query. Import `JsonTable` from `@massivedatascope/loom-front/data`; `ResultBuffer` from `@massivedatascope/loom-front/arrow`; and `ResultsGrid` from `@massivedatascope/loom-front/grid`.

See it in the playground: run `npm run playground` and open `#sources` and `#grid`.

`ResultsGrid` reads its rows from a `TabularSource`: typed columns, values and how far the result has got. The library
brings two: `JsonTable` (`data`) for JSON rows and `ResultBuffer` (`arrow`) for Arrow batches. Moving a screen from
one to the other changes only the line that creates the source, and JSON alone does not need `apache-arrow` installed.

<!-- readme-json-example:start -->

```tsx
import { ApiError } from "@massivedatascope/loom-front/core";
import { JsonTable, type JsonRow } from "@massivedatascope/loom-front/data";
import { ResultsGrid } from "@massivedatascope/loom-front/grid";

export const orders = new JsonTable({
  columns: [
    { name: "order_id", type: "int64", isNullable: false },
    { name: "amount", type: "decimal" },
    { name: "created_at", type: "timestamp" },
  ],
});

let lastRequest = 0;

export async function loadOrders(fetchRows: () => Promise<readonly JsonRow[]>) {
  const request = ++lastRequest;
  orders.open();
  try {
    const rows = await fetchRows();
    if (request !== lastRequest) return; // A newer request owns the table now.
    orders.append(rows);
    orders.close("complete");
  } catch (failure) {
    if (request === lastRequest) orders.fail(ApiError.from(failure, "request_failed"));
  }
}

export function Orders() {
  return <ResultsGrid buffer={orders} status={{ kind: "complete" }} />;
}
```

<!-- readme-json-example:end -->

This block is `tests/docs/readme-json-example.tsx`, which its test runs.

Columns are declared, never guessed. Their types are:

| Type        | What each row brings                                                                    |
| ----------- | --------------------------------------------------------------------------------------- |
| `int64`     | An integer. As a text past 2^53 - 1, where `JSON.parse` would already have changed it   |
| `float64`   | A number, or `"NaN"`, `"Infinity"` or `"-Infinity"`                                     |
| `decimal`   | A text such as `"10.50"`, so that no digit is lost                                      |
| `utf8`      | A text                                                                                  |
| `bool`      | `true` or `false`                                                                       |
| `timestamp` | ISO 8601 with its zone, up to nanoseconds: `"2026-07-01T10:00:00Z"`. It is shown in UTC |
| `date`      | `"2026-07-01"`                                                                          |
| `json`      | Any JSON value, shown as its text                                                       |

- **Overlapping requests.** A table cannot tell which request its rows come from. When a newer request may start before
  an older one ends, drop the older answer, as `loadOrders` does.
- **Column titles.** A column may carry a `label`, shown by the grid and the charts instead of its `name`. The keys of
  the rows, the columns a chart is given and a CSV file keep the `name`.
- **Nulls.** A null and a missing key read the same. With `isNullable: false`, either is refused.
- **A value that does not fit.** `append` throws an `ApiError` with the code `invalid_row` that names the row and the
  column (`rows[3].amount`), never the value. That batch does not go in; the rows before it stay, and the grid says that
  the result failed.
- **Exactness.** `cell(row, column).fullText()` is always the exact value. `numberAt(row, column)` is only its
  position on an axis, rounded to the nearest double.
- **Copying a cell.** Ctrl or Cmd + C, or the button in the cell's detail, copies the exact value, and the grid says
  for a moment whether it could. `onCopyCell` is told of each request, before its outcome is known.
- **Language.** `JsonTable` accepts the same `locale` and `timeZone` as `CellFormatter` (see
  [Locale-aware values](locale.md)).

## Arrow query status belongs to the product

`QueryStatus` is the minimum the library understands: `state`, `rows`, `isTruncated` and `error`. The
`ArrowQueryTransport<TStatus>` port, `ArrowQueryController<TStatus>` and `useQuerySession<Resource, TStatus>` accept
a product status that extends it, and a completed execution returns it whole in `status`:

```ts
interface MyQueryStatus extends QueryStatus {
  readonly bytes: number;
}

class MyQueryTransport implements ArrowQueryTransport<MyQueryStatus> {
  // start, status (resolves to a MyQueryStatus) and cancel
}

// In the screen, once the execution has completed:
if (execution.kind === "completed") show(execution.status.rows, execution.status.bytes);
```

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`ResultsGrid`, `DEFAULT_GRID_LABELS`:

<!-- DEFAULT_GRID_LABELS:start -->

| Key               | Default                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------- |
| `gridName`        | `Query results`                                                                         |
| `idleTitle`       | `No results yet`                                                                        |
| `idleDescription` | `Run a query to see rows here.`                                                         |
| `running`         | `Running query`                                                                         |
| `emptyResult`     | `The query returned no rows`                                                            |
| `incomplete`      | `Partial result: the stream ended early, rows below are not the whole answer`           |
| `truncated`       | `Row limit reached: only the first rows are shown`                                      |
| `overBudget`      | `Memory limit reached: only the rows that fit are shown, they are not the whole answer` |
| `failed`          | `Query failed: rows below, if any, are not the whole answer`                            |
| `cancelled`       | `Query cancelled: rows below, if any, are not the whole answer`                         |
| `cellValue`       | `Cell value`                                                                            |
| `close`           | `Close`                                                                                 |
| `copy`            | `Copy`                                                                                  |
| `copied`          | `Copied`                                                                                |
| `copyFailed`      | `Could not copy`                                                                        |
| `resizeHint`      | `Shift + Left or Right arrow resizes this column`                                       |

<!-- DEFAULT_GRID_LABELS:end -->
