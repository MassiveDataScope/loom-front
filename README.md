# loom-front

[![npm](https://img.shields.io/npm/v/@massivedatascope/loom-front)](https://www.npmjs.com/package/@massivedatascope/loom-front)
[![CI](https://github.com/MassiveDataScope/loom-front/actions/workflows/ci.yml/badge.svg)](https://github.com/MassiveDataScope/loom-front/actions/workflows/ci.yml)
[![Coverage](https://codecov.io/gh/MassiveDataScope/loom-front/graph/badge.svg)](https://codecov.io/gh/MassiveDataScope/loom-front)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/MassiveDataScope/loom-front/badge)](https://scorecard.dev/viewer/?uri=github.com/MassiveDataScope/loom-front)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18000/badge)](https://www.bestpractices.dev/projects/18000)
[![License](https://img.shields.io/npm/l/@massivedatascope/loom-front)](https://github.com/MassiveDataScope/loom-front/blob/master/LICENSE)

Framework-agnostic front-end building blocks for systems built with [loom](https://github.com/MassiveDataScope/loom-py).
It is to the front end what `loom-kernel` is to the back end.

loom-front consumes the `loom.rest` HTTP contract in two formats, JSON and Arrow IPC, and provides layered pieces
from which each product, or each client, assembles its own front end. It never imports anything from a product.

## Table of contents

- [Install](#install)
- [Entry points](#entry-points)
- [Usage](#usage)
- [Rows from JSON or Arrow](#rows-from-json-or-arrow)
- [Tables and listings](#tables-and-listings)
- [CSV download and roles](#csv-download-and-roles)
- [Charts](#charts)
- [Live data](#live-data)
- [Reading and sending](#reading-and-sending)
- [Forms and dates](#forms-and-dates)
- [Session](#session)
- [Menus, panels, tips and copying](#menus-panels-tips-and-copying)
- [Styles, theme and branding](#styles-theme-and-branding)
- [Notices](#notices)
- [Locale-aware values](#locale-aware-values)
- [Where state lives in a product](#where-state-lives-in-a-product)
- [Testing your adapters](#testing-your-adapters)
- [Security](#security)
- [Contributing](#contributing)
- [License](#license)

## Install

```sh
npm install @massivedatascope/loom-front
```

Every release is published from CI with [npm provenance](https://docs.npmjs.com/generating-provenance-statements);
`npm audit signatures` verifies it.

Requirements:

- Node.js 24 or later.
- ESM only. Types resolve with `moduleResolution` set to `Bundler`, `Node16` or `NodeNext`.
- Peer dependencies are optional and vary by entry point: install only those of the entry points you use (see below).

## Entry points

Each layer is a subpath export. Code that only speaks JSON installs neither Arrow nor React.

| Subpath                    | Provides                                                                                                                                                                                                                                                                                                                                                            | Requires                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `core`                     | `ApiError` (the only error screens see), `Violation`, the `TokenSource` and `CsrfTokenSource` ports, `CLIENT_ERROR_CODES`, `SignInFailure`; `NoticeCenter` and `Notice`, the notice queue (see [Notices](#notices))                                                                                                                                                 | nothing                                                                 |
| `http`                     | `LoomClient<Paths>` over `openapi-fetch`, with safe credential handling (see [Security](#security)); `CookieCsrfTokenSource`                                                                                                                                                                                                                                        | `openapi-fetch` (installed as a dependency)                             |
| `arrow`                    | `ArrowStreamReader`, `ResultBuffer`, `CellFormatter`, the `ArrowQueryTransport` port and `ArrowQueryController`                                                                                                                                                                                                                                                     | `apache-arrow` ^18.1                                                    |
| `data`                     | `TabularSource`, the one way the grid reads rows, `JsonTable`, its source for JSON rows (see [Rows from JSON or Arrow](#rows-from-json-or-arrow)), and `LiveTable`, for rows that keep arriving                                                                                                                                                                     | nothing                                                                 |
| `live`                     | `EventChannel`, a reconnecting Server-Sent Events channel (see [Live data](#live-data)); `EventNotices` and `WebSystemNotifier` (see [Notices from the server](#notices-from-the-server))                                                                                                                                                                           | nothing                                                                 |
| `session`                  | `Session`, `CookieSessionGateway`, `TokenSessionGateway`, `WebSessionTabs`, `ReturnPath`; `SessionExpiry`, the closing warning, with `WebPersonActivity` and the `SessionClock` and `PersonActivity` ports (see [Session](#session))                                                                                                                                | nothing                                                                 |
| `react`                    | `useQuerySession`, `useSession`, `useSessionExpiry`                                                                                                                                                                                                                                                                                                                 | `react` ^19                                                             |
| `query`                    | `QueryStore`, `useRead`, `useCommand` and `QueryView`: one request for each piece of data, commands sent once (see [Reading and sending](#reading-and-sending))                                                                                                                                                                                                     | `react` ^19, `@tanstack/react-query` ^5.108.9                           |
| `ui`                       | Accessible components (`Button`, `Dialog`, `Tabs`, `ErrorNotice`, `NoticeRegion`, `TypeBadge`, `Icon`…), `DataTable`, `Pagination`, `CursorPagination`, `FacetList`, `FilterTags` (see [Tables and listings](#tables-and-listings)), `Column`/`ColumnType`, `ThemePreference`; `SignInError`, `AccountMenu`, `AccessDenied`, `SessionExpiryDialog`; `ErrorBoundary` | `react` ^19                                                             |
| `grid`                     | `ResultsGrid`, a virtualized table over any `TabularSource`                                                                                                                                                                                                                                                                                                         | `react` ^19, `@tanstack/react-virtual` ^3.14                            |
| `charts`                   | `LineChart`, `AreaChart`, `BarChart`, `RangeChart`, `Histogram`, `ScatterChart`, `Heatmap` and `StateTimeline` over any `TabularSource`, and `Figure` (see [Charts](#charts))                                                                                                                                                                                       | `react` ^19, `@tanstack/charts` ^1.5.1, `@tanstack/react-virtual` ^3.14 |
| `testing`                  | In-memory doubles of the ports a consumer implements, for any test runner (see [Testing your adapters](#testing-your-adapters))                                                                                                                                                                                                                                     | `apache-arrow` ^18.1 for `ScriptedArrowQueryTransport`                  |
| `testing/vitest`           | Contract suites for those ports, run from Vitest                                                                                                                                                                                                                                                                                                                    | `vitest` ^4, `apache-arrow` ^18.1                                       |
| `tokens.css`, `styles.css` | Neutral design tokens and the component styles                                                                                                                                                                                                                                                                                                                      | —                                                                       |

The library ships no product vocabulary. `Icon` draws the SVG path it receives in `path`; each product keeps its
own icons and components.

## Usage

### A loom API and its validation error

`paths` is generated by `openapi-typescript` from the contract the API publishes. Any non-2xx response arrives as
an `ApiError` carrying the message, the per-field violations and the `trace_id` of loom's error body.

<!-- readme-example:start -->

```tsx
import { useState } from "react";
import { ApiError } from "@massivedatascope/loom-front/core";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { Button, ErrorNotice } from "@massivedatascope/loom-front/ui";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });

export function CreateTable() {
  const [error, setError] = useState<ApiError | null>(null);

  async function create() {
    try {
      await client.api.POST("/tables", { body: { name: "orders" } });
      setError(null);
    } catch (failure) {
      setError(ApiError.from(failure, "request_failed"));
    }
  }

  return (
    <>
      <Button onClick={create}>Create table</Button>
      {error ? <ErrorNotice title="Could not create the table" error={error} /> : null}
    </>
  );
}
```

<!-- readme-example:end -->

This block is the very file that `tests/docs/readme-example.test.tsx` runs against a mocked API answering with a
loom 422, so the example cannot silently go stale.

### A time limit for requests

`new LoomClient<paths>({ baseUrl: "/api/v1", timeoutMs: 10_000 })` gives each send that long to receive the
answer's headers. Without `timeoutMs` there is no limit.

- A `GET` or `HEAD` that runs out fails with `timeout`, which may be retried. A command ends as `unconfirmed`: the
  server may have applied it, and the library never sends it again.
- A successful body is never cut, so an Arrow stream may last longer. The body of a refusal is read within the same
  time; if it runs out, the `ApiError` still has the status the server answered.
- A slow query answers its headers late: give it a client with a longer limit, or with none.

### A screen that fails

```tsx
<ErrorBoundary resetKey={path} onError={(error, { traceId }) => report(error, traceId)}>
  <Screen />
</ErrorBoundary>
```

`ErrorBoundary`, from `ui`, shows in place of its children that something failed, with a retry and the trace id
when there is one, never the error's message or stack. A change of `resetKey` shows the children again. `labels`
translates its words and `fallback` replaces it. Like any React error boundary, it does not see failures of event
handlers or of asynchronous work.

### Arrow query status belongs to the product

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

## Rows from JSON or Arrow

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
- **Nulls.** A null and a missing key read the same. With `isNullable: false`, either is refused.
- **A value that does not fit.** `append` throws an `ApiError` with the code `invalid_row` that names the row and the
  column (`rows[3].amount`), never the value. That batch does not go in; the rows before it stay, and the grid says that
  the result failed.
- **Exactness.** `cell(row, column).fullText()` is always the exact value. `numberAt(row, column)` is only its
  position on an axis, rounded to the nearest double.
- **Language.** `JsonTable` accepts the same `locale` and `timeZone` as `CellFormatter` (see
  [Locale-aware values](#locale-aware-values)).

## Tables and listings

`DataTable` (`ui`) draws a real `<table>` from columns declared as data, with rows or groups of rows. It is
controlled: the selection, the order, the page and the filters are the host's, and the rows stay as they are until
the host gives others.

<!-- readme-table-example:start -->

```tsx
import { useState } from "react";
import { DataTable, Pagination, type DataTableColumn, type TableSort } from "@massivedatascope/loom-front/ui";

interface Part {
  readonly id: string;
  readonly name: string;
  readonly stock: number;
}

const PARTS: readonly Part[] = [
  { id: "a", name: "Axle", stock: 4 },
  { id: "b", name: "Bolt", stock: 90 },
  { id: "c", name: "Cam", stock: 12 },
];
const LIMIT = 2;
const COLUMNS: readonly DataTableColumn<Part>[] = [
  { key: "name", header: "Part", cell: (part) => part.name, isRowHeader: true, isSortable: true },
  { key: "stock", header: "Stock", cell: (part) => part.stock, alignment: "end" },
];

export function Stock() {
  const [sort, setSort] = useState<TableSort>({ column: "name", direction: "ascending" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  // A server does this part: the table only asks for an order.
  const sorted = sort.direction === "ascending" ? PARTS : [...PARTS].reverse();

  return (
    <>
      <DataTable
        label="Parts"
        columns={COLUMNS}
        rows={sorted.slice((page - 1) * LIMIT, page * LIMIT)}
        rowKey={(part) => part.id}
        selection={{ selectedKey: selected, onSelect: (part) => setSelected(part.id) }}
        sorting={{ current: sort, onSort: setSort }}
      />
      <Pagination
        label="Pages of parts"
        page={page}
        limit={LIMIT}
        totalCount={PARTS.length}
        hasNext={page * LIMIT < PARTS.length}
        onChoose={setPage}
      />
    </>
  );
}
```

<!-- readme-table-example:end -->

- With `selection` (`{ selectedKey, onSelect, onOpen? }`) the table is a grid with one tab stop: arrows, Home and End
  move and select, Space selects, Enter and a double click open. `onSelect` says whether the pointer or the keyboard
  chose, to add a history entry or replace it. A click or a key born in a control inside a cell stays with that control.
- The row with the focus is the tab stop while it has it. If a redraw moves it or takes it away, the focus goes to the
  same row, or to the tab stop; it is never taken from another control.
- The selected row is brought into view when the table arrives or the selection comes from outside. Give the frame a
  height with `className` and the header stays at its top, never over the row in use. `ref` gives `focusRow(key)`, to
  give the focus back after closing a panel.
- With `sorting` (`{ current, onSort }`) each column marked `isSortable` has a button in its header. A column's
  `className` goes on its header and cells, to hide it on a narrow screen. Keep `columns` and `rows` between draws and
  selecting redraws only two rows.
- `Pagination` shows "1–50 of 120" and the pages beside; `CursorPagination` goes back to the first page or on to the
  next. A control that leads nowhere stays focusable, marked `aria-disabled`. Numbers are formatted by
  `labels.range`.
- `FacetList` is one choice among several with optional counts, an option with none cannot be chosen. `FilterTags`
  shows the filters in force, each removable; a tag with `isIdle` says that it filters nothing.
- The pieces of navigation take `hrefOf`, to be links, or `onChoose`, to be buttons: exactly one of the two.
- A listing that reads from the server has to keep the last answer while the next one comes, or what had the focus
  leaves the screen with it.

## CSV download and roles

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

## Charts

The charts read the same `TabularSource` as the grid: a `JsonTable`, a `LiveTable` or a `ResultBuffer`. The columns to
draw are named; the rows are never copied into another shape by the product.

<!-- readme-charts-example:start -->

```tsx
import { useState } from "react";
import { LineChart, type RowSelection } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const latency = new JsonTable({
  columns: [
    { name: "hour", type: "timestamp" },
    { name: "api", type: "float64" },
    { name: "worker", type: "float64" },
  ],
});
latency.open();
latency.append([
  { hour: "2026-07-01T10:00:00Z", api: 120.5, worker: 80 },
  { hour: "2026-07-01T11:00:00Z", api: 157.9, worker: null },
  { hour: "2026-07-01T12:00:00Z", api: 141, worker: 86.2 },
]);
latency.close("complete");

export function Latency() {
  const [picked, setPicked] = useState<RowSelection>();
  return (
    <>
      <LineChart
        source={latency}
        label="Response time by hour"
        x="hour"
        series={[
          { column: "api", label: "API" },
          { column: "worker", label: "Worker" },
        ]}
        references={[{ label: "Target", value: 150 }]}
        onSelect={setPicked}
        {...(picked && { selection: picked })}
      />
      {picked && <p>Picked: {latency.cell(picked.row, 0).fullText()}</p>}
    </>
  );
}
```

<!-- readme-charts-example:end -->

This block is `tests/docs/readme-charts-example.tsx`, which its test runs.

| Component                | Draws                                            | Columns                                                     |
| ------------------------ | ------------------------------------------------ | ----------------------------------------------------------- |
| `LineChart`, `AreaChart` | Values over numbers, dates or instants           | `x`, `series`                                               |
| `BarChart`               | A group of bars per row, from zero               | `category`, `series`                                        |
| `RangeChart`             | A typical value between its extremes             | `x`, `typical`, `min`, `max`                                |
| `Heatmap`                | How much there is in each cell of two categories | `x`, `y`, `value`                                           |
| `StateTimeline`          | What state each thing was in over time           | `lane`, `start`, `end`, `state`, and the `states` there are |
| `Histogram`              | How the values of one column spread              | `value`, and `binCount` to fix the intervals                |
| `ScatterChart`           | A point per row, by two measures                 | `x`, `y`, and `group` to tell them apart                    |

- **What a person can do.** Point, touch or use the arrow keys to read exact values, Enter to select, and "Show table"
  to see the same rows as a grid. Series also differ by dash, texture or shape, never by colour alone.
- **Selection.** `onSelect` gives the row of the source as it is numbered then, or the interval in a histogram. Pass it
  back as `selection` to mark it. Copy what you need from the row at once if the source is live: old rows leave it.
- **Nulls.** A null breaks a line and leaves out a bar or a point. A histogram says how many rows it could not count.
- **Many rows.** A line or a scatter chart draws the points its pixels can show, extremes and gaps included. Bars are
  not reduced: aggregate before drawing thousands of them.
- **Bars.** Every row is a bar group, in the order of the rows. A repeated category appears twice. `layout` is
  `"grouped"`, `"stacked"` or `"percent"`, and `orientation="horizontal"` leaves room for long names.
- **Rows that cannot be drawn.** A negative value in a stack, a minimum above its maximum, two rows for one cell or an
  end before its start is said on screen, and `onProblem` gets its row and column, never the value.
- **Texts and formats.** `labels` replaces any text, `formatNumber` and `formatTime` included. Time axes are in UTC.
- **Content Security Policy.** Charts work under a strict one, with Trusted Types and no inline script.

`Figure` shows one value with its name, its change and a small line of how it got there. The value and the change come
already formatted, and `tone` says whether the change is good or bad news: without it, it is not judged.

A `StateTimeline` ships no states: the product describes its own. It keeps no clock either, so a span with no end is
drawn up to the `now` it is given.

<!-- readme-timeline-example:start -->

```tsx
import { StateTimeline, type ChartState } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const jobs = new JsonTable({
  columns: [
    { name: "job", type: "utf8" },
    { name: "started_at", type: "timestamp" },
    { name: "ended_at", type: "timestamp" },
    { name: "status", type: "utf8" },
  ],
});
jobs.open();
jobs.append([
  { job: "extract", started_at: "2026-07-01T10:00:00Z", ended_at: "2026-07-01T10:20:00Z", status: "ok" },
  { job: "extract", started_at: "2026-07-01T10:30:00Z", ended_at: null, status: "running" },
]);
jobs.close("complete");

const STATES: readonly ChartState[] = [
  { value: "ok", label: "Succeeded", tone: "success", texture: "solid" },
  { value: "running", label: "Running", tone: "info", texture: "dots" },
];

export function Jobs({ now }: { readonly now: Date }) {
  return (
    <StateTimeline
      source={jobs}
      label="Jobs this morning"
      lane="job"
      start="started_at"
      end="ended_at"
      state="status"
      states={STATES}
      now={now}
    />
  );
}
```

<!-- readme-timeline-example:end -->

This block is `tests/docs/readme-timeline-example.tsx`, which its test runs.

### A chart as an image

Every chart drawn on a canvas takes a `ref`, and `toImage()` gives it as a PNG: its title, drawing, legend or scale,
reference values and notes, in the theme of that moment and at the screen's pixel ratio. Data that is partial or still
loading is said in the image as on screen. The focus, the detail, the selection and the table are left out. It answers
`null` while nothing is drawn, the drawing is of rows from before (the chart dims it), or the chart is hidden or has no
size. It rejects when the browser cannot encode the drawing. The library puts no button anywhere: that is the product's.
`Figure` has no canvas, so it gives no image.

<!-- readme-chart-image-example:start -->

```tsx
import { useRef } from "react";
import { BarChart, type ChartHandle } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const orders = new JsonTable({
  columns: [
    { name: "region", type: "utf8" },
    { name: "orders", type: "int64" },
  ],
});
orders.open();
orders.append([
  { region: "North", orders: 120 },
  { region: "South", orders: 87 },
]);
orders.close("complete");

export function Orders({ onImage }: { readonly onImage: (png: Blob) => void }) {
  const chart = useRef<ChartHandle>(null);
  const takeImage = async () => {
    const png = await chart.current?.toImage();
    if (png) onImage(png);
  };
  return (
    <>
      <BarChart
        ref={chart}
        source={orders}
        label="Orders by region"
        category="region"
        series={[{ column: "orders", label: "Orders" }]}
      />
      <button type="button" onClick={() => void takeImage()}>
        Save image
      </button>
    </>
  );
}
```

<!-- readme-chart-image-example:end -->

This block is `tests/docs/readme-chart-image-example.tsx`, which its test runs.

### A span of a chart

`LineChart`, `AreaChart` and `RangeChart` take a `span`, a stretch of x given in the values of the axis (milliseconds for
dates and instants), and draw it alone: points are reduced within it, so looking closer shows detail, lines are cut at
its edges and y stays as for all the rows. It is controlled: `onSpanChange` is told of what a person asks for, and of
`null` to show everything. Without it nothing changes the span, and the chart behaves as one without.

- **Mouse or pen.** Drag across the drawing; a move under 4 px is still a click, and Escape drops the drag. A finger
  does not drag: that gesture scrolls the page.
- **Keyboard.** From the point being read, Shift with Left, Right, Home or End extends a span, Enter shows it and
  Escape drops it.
- **Leaving.** With a span, a "Show all" button (`labels.showAll`) asks for `null`.

The keys walk the points of the span; the table still lists every row, and the image shows what is on screen. A span
with no points is said under the chart. `from` not below `to`, or an end that is not finite, is a `RangeError`. A
product that wants finer data from its server has the two values.

<!-- readme-chart-span-example:start -->

```tsx
import { useState } from "react";
import { LineChart, type ChartSpan } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const queue = new JsonTable({
  columns: [
    { name: "minute", type: "int64" },
    { name: "waiting", type: "float64" },
  ],
});
queue.open();
queue.append(Array.from({ length: 60 }, (_, minute) => ({ minute, waiting: minute % 7 })));
queue.close("complete");

export function Queue() {
  const [span, setSpan] = useState<ChartSpan | null>(null);
  return (
    <>
      <LineChart
        source={queue}
        label="Jobs waiting by minute"
        x="minute"
        series={[{ column: "waiting", label: "Waiting" }]}
        span={span}
        onSpanChange={setSpan}
      />
      {span && (
        <p>
          Minutes {Math.ceil(span.from)} to {Math.floor(span.to)}
        </p>
      )}
    </>
  );
}
```

<!-- readme-chart-span-example:end -->

This block is `tests/docs/readme-chart-span-example.tsx`, which its test runs.

## Live data

`EventChannel` (`live`) keeps a Server-Sent Events stream connected, and `LiveTable` (`data`) is a `TabularSource`
whose rows keep arriving. The product writes the line that turns an event into rows: the library fixes no format.

<!-- readme-live-example:start -->

```tsx
import { useEffect, useSyncExternalStore } from "react";
import { LiveTable, type JsonRow } from "@massivedatascope/loom-front/data";
import { ResultsGrid } from "@massivedatascope/loom-front/grid";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { EventChannel } from "@massivedatascope/loom-front/live";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });

export const readings = new LiveTable({
  columns: [
    { name: "sensor", type: "utf8", isNullable: false },
    { name: "value", type: "float64" },
    { name: "read_at", type: "timestamp" },
  ],
  maxRows: 5_000,
});
readings.open();

export const channel = new EventChannel({
  open: async (init) => (await client.api.GET("/readings/events", { ...init, parseAs: "stream" })).response,
  onProblem: (problem) => console.error(problem.code),
});

channel.onEvent((event) => {
  if (event.type === "readings") readings.append(JSON.parse(event.data) as JsonRow[]);
});

export function Readings() {
  const { state, mayHaveGap } = useSyncExternalStore(channel.subscribe, channel.getSnapshot);

  useEffect(() => {
    channel.connect();
    return () => channel.close();
  }, []);

  return (
    <>
      <p>
        Connection: {state}
        {mayHaveGap ? " (some readings may be missing)" : null}
      </p>
      <ResultsGrid buffer={readings} status={{ kind: "complete" }} isFollowing />
    </>
  );
}
```

<!-- readme-live-example:end -->

This block is `tests/docs/readme-live-example.tsx`, which its test runs.

- **Credentials.** `open` is the product's own request, so the stream travels with the same protection as the rest (see
  [Security](#security)): the browser's `EventSource` cannot send headers, and this never puts a token in the URL. Pass
  on everything it receives: the headers, the signal and `redirect: "error"`.
- **Cuts.** The channel connects again on its own, waiting a random time that grows up to 30 s, or longer when the
  server asks for it with `retry:` or `Retry-After`. A refused credential or any other permanent answer fails it, and a
  204 closes it: neither is retried.
- **Nothing missing, nothing twice.** When events carry an `id`, the channel resumes with `Last-Event-ID` and drops the
  ones it has already seen (the last 1,000). When they do not, `mayHaveGap` turns true after a cut: load the data again
  and call `acknowledgeGap()`.
- **Following.** `isFollowing` keeps the newest rows in view. It lets go while a person has scrolled back or is on a row
  in view, and takes up again at the end. The status is `complete` because the rows held are all there are: `running`
  would show a progress bar for as long as the page is open.
- **Limits.** The table keeps the most recent `maxRows` (10,000 by default) and repaints at most once a frame. An event
  over `maxEventBytes` (1 MiB by default) is dropped and reported to `onProblem`, as is a listener that throws; the
  channel stays open.
- **Place.** When old rows leave, the grid keeps the scroll and the focused cell on the same rows.

### From a webhook to the screen

A browser cannot receive a webhook. The third party calls your server, and your server tells the page:

1. The third party posts the webhook to **your server**.
2. The server checks its signature over the raw body, before reading it, and refuses it when it does not match. The
   secret never reaches the browser.
3. The server drops the ones it already has, stores the event with an increasing `id` and answers at once.
4. The server sends it to the connected pages the person may see it on, as `id:`, `event:` and `data:`. To a page that
   comes back with `Last-Event-ID`, it first sends what came after that id.

## Reading and sending

`query` reads from the server once for each piece of data and sends each command once. It builds on
[TanStack Query](https://tanstack.com/query) (`@tanstack/react-query`, an optional peer).

<!-- readme-query-example:start -->

```tsx
import { LoomClient } from "@massivedatascope/loom-front/http";
import { QueryStore, QueryStoreProvider, QueryView, useRead, type Read } from "@massivedatascope/loom-front/query";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });
const bike = (id: string): Read<{ name: string }> => ({
  key: ["bikes", id],
  load: async ({ signal }) => (await client.api.GET("/bikes/{id}", { params: { path: { id } }, signal })).data!,
});
export const store = new QueryStore();

function Bike({ id }: { readonly id: string }) {
  return <QueryView query={useRead(bike(id))}>{({ name }) => <h2>{name}</h2>}</QueryView>;
}

export const App = () => (
  <QueryStoreProvider store={store}>
    <Bike id="7" />
  </QueryStoreProvider>
);
```

<!-- readme-query-example:end -->

Turning a page, ordering or filtering changes the key, and a new key has nothing to show yet. `keepsPrevious` keeps
the last answer on screen meanwhile, so that the list and its focus stay where they are:

<!-- readme-pages-example:start -->

```tsx
import { useState } from "react";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { QueryStore, QueryStoreProvider, QueryView, useRead, type Read } from "@massivedatascope/loom-front/query";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });
const bikes = (page: number): Read<{ names: string[] }> => ({
  key: ["bikes", page],
  load: async ({ signal }) => (await client.api.GET("/bikes", { params: { query: { page } }, signal })).data!,
});
export const store = new QueryStore();

function Bikes() {
  const [page, setPage] = useState(1);
  const query = useRead(bikes(page), { keepsPrevious: true });
  const isPrevious = query.state.status === "ready" && query.state.isPrevious;
  return (
    <>
      <QueryView query={query}>
        {({ names }) => (
          <ul aria-busy={isPrevious}>
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        )}
      </QueryView>
      <button onClick={() => setPage(page + 1)}>Next page</button>
    </>
  );
}

export const App = () => (
  <QueryStoreProvider store={store}>
    <Bikes />
  </QueryStoreProvider>
);
```

<!-- readme-pages-example:end -->

The state is then `ready` with `isPrevious` and `isRefreshing`. The first read is still `loading`, a key that fails is
`failed` rather than silently showing the old answer, and nothing is kept from an earlier session. Use it only for the
same list: between two records it would show the data of one as the other's.

- A `Read` is `{ key, load, freshForMs? }`: the key is made of the data of the request, and `load` gets a `signal`
  and a `load` for reading other reads through the cache. It never answers `undefined`.
- Components with the same key share one request, started while they are drawn, so a view transition does not delay
  it. It is cancelled once nobody waits. An answer stays fresh for 30 s; drawing again asks nothing.
- `new QueryStore({ session })` forgets everything when the session ends or another person takes over, asks nothing
  while it is closed, and reads what is mounted again on the next one. Renewing changes nothing.
- `store.refresh(...prefixes)` reads again what is shown and marks the rest. `put` paints a known answer, still to be
  read, and drops an older one on its way; `peek` gives the server's last one without asking.
- `useCommand({ send, refreshes })` sends once at a time and never retries. It refreshes after a success and after
  `unconfirmed`, since the server may have applied it.
- `QueryView` draws progress, the content, a not-found, or the `ApiError` with a retry only where it may help; its
  words are `labels`.

Nothing is retried, nor asked for on window focus or on reconnecting.

### Avoiding cascades of requests

A request starts when something that reads it is drawn. If a child is drawn only once its parent has its answer, the
child's request waits for the parent's.

- Call every `useRead` a screen needs in the screen itself, not only in the children that show them: they all go out
  together, and the children share them.
- A list and a detail are two keys: changing the open record does not read the list again. `put` the summary the list
  already has under the detail's key to paint it while the whole record arrives.
- Data made of several answers is one composed read, `load: async ({ load }) => Promise.all(ids.map((id) =>
load(part(id))))`: each part is asked for at most once, however many reads need it.
- Refreshing a part does not refresh what was composed from it: give `refreshes` both keys.

## Forms and dates

`ui` draws native controls with their label, hint and errors, and places what the server refused. It keeps no values,
no schema and no form state: the value of each control is yours.

<!-- readme-form-example:start -->

```tsx
import { useCommand } from "@massivedatascope/loom-front/query";
import { Button, ConfirmDialog, ErrorNotice, Form, TextField } from "@massivedatascope/loom-front/ui";
import { useState } from "react";

interface BikeActionsProps {
  rename(name: string): Promise<void>;
  retire(reason: string): Promise<void>;
}

export function BikeActions({ rename, retire }: BikeActionsProps) {
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [isAsked, setIsAsked] = useState(false);
  const renaming = useCommand({ send: rename, refreshes: [["bikes"]] });
  const retiring = useCommand({ send: retire, refreshes: [["bikes"]] });
  const refused = renaming.state.status === "failed" ? renaming.state.error : undefined;
  const failure = retiring.state.status === "failed" ? retiring.state.error : undefined;
  return (
    <>
      <Form violations={refused?.violations} onSubmit={() => renaming.send(name)}>
        <TextField name="name" label="Name" value={name} onChange={(event) => setName(event.target.value)} />
        <Button type="submit" variant="primary">
          Rename
        </Button>
        {refused && refused.violations.length === 0 ? <ErrorNotice error={refused} /> : null}
      </Form>
      <Button
        variant="danger"
        onClick={() => {
          retiring.reset();
          setIsAsked(true);
        }}
      >
        Retire
      </Button>
      <ConfirmDialog
        isOpen={isAsked && retiring.state.status !== "done"}
        title="Retire this bike?"
        confirmLabel="Yes, retire it"
        isDangerous
        isBusy={retiring.state.status === "sending"}
        violations={failure?.violations}
        onConfirm={() => retiring.send(reason)}
        onCancel={() => setIsAsked(false)}
      >
        <TextField name="reason" label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} />
        {failure && failure.violations.length === 0 ? <ErrorNotice error={failure} /> : null}
      </ConfirmDialog>
    </>
  );
}
```

<!-- readme-form-example:end -->

- `TextField`, `SelectField`, `CheckboxField`, `RadioField` and `DateField` take a `name`, a `label`, and optionally a
  `hint`, an `error` of your own and `isLabelHidden`; the rest goes to the native control.
- A violation is shown beside the field on screen whose `name` is its `field`, so give each field of a form its own. The others are listed at the top of the
  form, so none is lost, also with fields that come and go.
- When a new list of violations arrives, by identity, the focus goes to the first wrong field of the page, or else to
  that list. Pass the same array for as long as it is the same answer, as `ApiError.violations` is.
- A date is the text `YYYY-MM-DD`, never a `Date`, so no time zone moves it. `PeriodField` holds `{ from, to }`, each
  end limiting the other; a start typed after the end is warned of, not corrected.
- `ConfirmDialog` opens on its first field, or else on the action that loses nothing. With `isBusy` it can neither be
  confirmed again nor left; with `isConfirmDisabled` it can still be cancelled. It does not close by itself: keep it
  open while you send, so it can say so and show what was refused. It holds a form of its own, so keep it outside any
  other form.
- The words are `labels`, in English by default.

## Session

`Session` looks after a person who has signed in, over a cookie the server keeps (recommended) or over a bearer
token. It renews once for everyone who was refused, ends the session here and in the other tabs, and cancels what
belonged to it.

It has no sign-in form of its own, knows no identity provider and stores nothing. The product names every route,
signs people in and then calls `session.start()`.

With a cookie:

<!-- readme-session-example:start -->

```tsx
import { useEffect, useState, type FormEvent } from "react";
import { SignInFailure } from "@massivedatascope/loom-front/core";
import { CookieCsrfTokenSource, LoomClient } from "@massivedatascope/loom-front/http";
import { EventChannel } from "@massivedatascope/loom-front/live";
import { useSession } from "@massivedatascope/loom-front/react";
import { CookieSessionGateway, Session, WebSessionTabs } from "@massivedatascope/loom-front/session";
import { AccountMenu, Button, SignInError } from "@massivedatascope/loom-front/ui";
import type { paths } from "./schema";

/** Without `session`: signing in, reading the account and signing out go through it. */
const plain = new LoomClient<paths>({ baseUrl: "/api/v1" });

const gateway = new CookieSessionGateway(
  {
    loadAccount: async (signal) => (await plain.api.GET("/auth/session", { signal })).data ?? null,
    signOut: async (csrfToken) => {
      const headers: Record<string, string> = csrfToken ? { "X-CSRF-Token": csrfToken } : {};
      await plain.api.POST("/auth/logout", { headers });
    },
  },
  new CookieCsrfTokenSource(),
);
export const session = new Session({ gateway, tabs: new WebSessionTabs({ name: "orders" }) });
/** For everything else. Its CSRF source is the gateway, not the cookie. */
export const client = new LoomClient<paths>({ baseUrl: "/api/v1", session, csrf: { source: gateway } });

export function App() {
  const { state, account, signOutState } = useSession(session);
  const [failure, setFailure] = useState<SignInFailure | null>(null);

  useEffect(() => {
    session.start().catch((error: unknown) => setFailure(SignInFailure.from(error)));
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget)) as { email: string; password: string };
    try {
      await plain.api.POST("/auth/password", { body });
      await session.start();
      setFailure(null);
    } catch (error) {
      setFailure(SignInFailure.from(error));
    }
  }

  if (account) {
    return (
      <>
        <AccountMenu account={account} onSignOut={() => void session.signOut()} />
        <Readings key={account.id} />
      </>
    );
  }
  if (state === "checking" && !failure) return null;
  return (
    <form onSubmit={signIn}>
      {signOutState === "unconfirmed" ? (
        <p role="alert">
          The server has not confirmed that you signed out.{" "}
          <Button onClick={() => void session.signOut()}>Try again</Button>
        </p>
      ) : null}
      <label>
        Email <input name="email" type="email" autoComplete="username" />
      </label>
      <label>
        Password <input name="password" type="password" autoComplete="current-password" />
      </label>
      <Button type="submit">Sign in</Button>
      <SignInError failure={failure} />
    </form>
  );
}

/** Mounted only while a session is open, so each session has its own channel. */
function Readings() {
  const [latest, setLatest] = useState("");

  useEffect(() => {
    const channel = new EventChannel({
      open: async (init) => (await client.api.GET("/readings/events", { ...init, parseAs: "stream" })).response,
      signal: session.signal,
    });
    channel.onEvent((event) => setLatest(event.data));
    channel.connect();
    return () => channel.close();
  }, []);

  return <p>Latest reading: {latest}</p>;
}
```

<!-- readme-session-example:end -->

With a token, only the gateway and the client change. Sign-in is the provider's, so there is no password form, and
there is no CSRF source:

<!-- readme-session-token-example:start -->

```ts
import { LoomClient } from "@massivedatascope/loom-front/http";
import { Session, TokenSessionGateway, WebSessionTabs } from "@massivedatascope/loom-front/session";
import { identityProvider } from "./identity-provider";
import type { paths } from "./schema";

const plain = new LoomClient<paths>({ baseUrl: "/api/v1" });

const gateway: TokenSessionGateway = new TokenSessionGateway({
  requestToken: (signal) => identityProvider.accessToken(signal),
  loadAccount: async (token, signal) => {
    const headers = { Authorization: `Bearer ${token}` };
    return (await plain.api.GET("/auth/session", { headers, signal })).data ?? null;
  },
  signOut: (token) => identityProvider.signOut(token),
});
export const session = new Session({ gateway, tabs: new WebSessionTabs({ name: "orders" }) });
export const client = new LoomClient<paths>({ baseUrl: "/api/v1", session, tokenSource: gateway });
```

<!-- readme-session-token-example:end -->

`identityProvider` stands for your OIDC library. Both blocks are files in `tests/docs`, which run with the tests.

How the pieces connect:

- **`LoomClient`**, with `session`. A 401 renews once. `GET` and `HEAD` are then repeated; a command only if the
  refusal says `invalid_token`, or was a 403 `csrf_rejected`. A request never crosses from one session to another,
  and a command never follows a redirect. A call cut by the end of the session fails with `session_ended`; a command
  that may have been applied under another person's cookie fails with `unconfirmed`. Signing in, reading the account
  and signing out use a client without `session`.
- **`EventChannel`**, with `signal: session.signal` and one channel per session. When the signal aborts, the channel
  fails for good.
- **Screens**: `useSession(session)`. `ui` has `SignInError`, `AccountMenu`
  and, for a 403, `AccessDenied`.
- **Coming back to a page**: `ReturnPath.from(url)` accepts only addresses of your own origin.
- **Signing out**: `signOut()` never rejects and closes the screen at once. If your server answers with the
  provider's sign-out address, keep it in your `signOut` call and go there once `signOutState` is `confirmed`.
- **A step-up refusal** (RFC 9470) is not renewed: `ApiError.challenge` says what the server asks for.

### Signing in

`SignInFailure.from(error)` keeps only what a person may be told: `rejected`, `too_many_attempts` (with the wait),
`unavailable` or `offline`. It drops the message, code, detail and cause, and `SignInError` shows it.

The front cannot hide what the server reveals. For an unknown account, a wrong password and a locked account, the
server must answer with the same status and body, in comparable time. Its attempt limit must not depend on whether
the account exists.

With a provider such as Google there is no form: the button is a link to your server's sign-in route, with the page to
come back to. When it fails, your server sends the person back with `rejected` or `unavailable` in the address, and
`SignInFailure.fromRedirect(value)` turns it into what `SignInError` shows. Any other text reads as `rejected`, and no
text as no failure.

The package carries no provider's logo. `playground/session` has a Google button ready to copy, with Google's own mark:
`GoogleSignIn.tsx`, `GoogleSignIn.module.css` and `google-g.svg`. Google
[sets rules](https://developers.google.com/identity/branding-guidelines) for its colours and its mark.

### Known limits

- With a token, a tab goes on as the same person until its token expires, even if another tab has signed in someone
  else.
- Signing out in one tab, or a session that expires there, ends the session in every tab of the product. With a token
  that includes a tab where someone else had signed in: it has to sign in again.
- Any script of the same origin can sign every tab out, through the `BroadcastChannel` the tabs share.
- Without `BroadcastChannel` or Web Locks, each tab goes on alone and finds out on its next request.
- `signOutState: "unconfirmed"` means the screen is closed but the server has not confirmed: the session may still be
  open there, and reloading may show it again. Say so and offer to call `signOut()` again. If the cookie is now
  another person's, this tab cannot end its own session on the server, and never ends theirs.
- A change of name or roles is seen on `session.refreshAccount()`.

### Expiry warning and activity

`SessionExpiry` keeps a session that is in use from closing for inactivity, and warns before one closes. The server's
count of the time is the only truth: it never ends a session on the browser's word. With the `session` and `client`
of the cookie example:

<!-- readme-session-expiry-example:start -->

```tsx
import { ApiError } from "@massivedatascope/loom-front/core";
import { useSessionExpiry } from "@massivedatascope/loom-front/react";
import { SessionExpiry, WebPersonActivity } from "@massivedatascope/loom-front/session";
import type { SessionClock, SessionTime } from "@massivedatascope/loom-front/session";
import { SessionExpiryDialog } from "@massivedatascope/loom-front/ui";
import { client, session } from "./readme-session-example";

class ServerClock implements SessionClock {
  loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    return ServerClock.timeOrNone(async () => (await client.api.GET("/auth/session/time", { signal })).data);
  }

  extend(signal: AbortSignal): Promise<SessionTime | null> {
    return ServerClock.timeOrNone(async () => (await client.api.POST("/auth/session/extend", { signal })).data);
  }

  /** `null` when there is no session any more. Anything else that fails is thrown: it cannot be known. */
  private static async timeOrNone(call: () => Promise<SessionTime | undefined>): Promise<SessionTime | null> {
    try {
      return (await call()) ?? null;
    } catch (error) {
      if (error instanceof ApiError && (error.isSessionRefusal || error.code === "session_ended")) return null;
      throw error;
    }
  }
}

/** One per session object, built outside the render. */
const expiry = new SessionExpiry({ session, clock: new ServerClock(), activity: new WebPersonActivity() });

/** Keep it mounted; it shows nothing until the warning is due. */
export function ClosingWarning() {
  const { isWarning, secondsLeft, canExtend, isExtending } = useSessionExpiry(expiry);
  return (
    <SessionExpiryDialog
      isOpen={isWarning}
      secondsLeft={secondsLeft}
      canExtend={canExtend}
      isExtending={isExtending}
      onStay={() => expiry.extend()}
      onDismiss={() => expiry.dismiss()}
      onSignOut={() => void session.signOut()}
    />
  );
}
```

<!-- readme-session-expiry-example:end -->

The server needs two calls. Both answer `{ idleSeconds, maxSeconds }`, the seconds left before closing for inactivity
and before the maximum length, and 401 when there is no session:

- one that reads the time and extends nothing;
- one that says the person is there: the idle time starts over and the maximum does not move. It changes state, so
  with a cookie it requires the CSRF value.

**What counts as activity**: keys, pointer, wheel and touch, made by the person. Not scrolling, which a live table
does by itself, and not an automatic refresh. All that is known is that there was some: not which key or where.

**How often it asks**, with the defaults (warn 5 minutes before, extend at most every 5 minutes):

- one reading when the session opens;
- while the person works, at most one extension every 5 minutes;
- one reading before warning, as another tab may have extended it, one in the last minute and one at zero;
- on coming back to the page, one reading if the server has not confirmed the session for 5 minutes.

It never asks on a period, nor while the page is hidden.

When the maximum length is what runs out, `canExtend` is `false` and the dialog asks to save and sign in again.

Known limits:

- Ordinary requests do not count as confirming the session: only the two calls above and a renewal do.
- A second visible window may go on warning after another one extended, until it gets the focus or reaches the last
  minute.
- Closing the page before an interval ends loses its last activity, and a failed extension is not sent again.
- A screen reader reading in browse mode may send the page no events, so its user can be warned while reading.
- With an idle time no longer than the warning, the warning shows almost at once.
- Build it outside the render and call `dispose()` when its session object goes away: built in an effect or in state,
  StrictMode disposes or duplicates it.

## Menus, panels, tips and copying

Four pieces of `ui` on the native `popover` attribute. A panel opens in the browser's top layer, below its button or
above it when there is no room, aligned with its start in either text direction, never outside the window, and
without portals or `z-index`.

<!-- readme-popovers-example:start -->

```tsx
import { Button, CopyButton, MenuButton, Popover, Tooltip } from "@massivedatascope/loom-front/ui";

export function RowActions({ id, onDelete }: { id: string; onDelete: () => void }) {
  return (
    <>
      <CopyButton text={id} label="Copy" name="Copy the order id" />
      <MenuButton
        label="Order actions"
        isIconOnly
        items={[
          { key: "open", label: "Open", href: `/orders/${id}` },
          { key: "delete", label: "Delete", isDangerous: true, onChoose: onDelete },
        ]}
      />
      <Popover label="About" title="About this order">
        <p>Order {id}</p>
      </Popover>
      <Tooltip text="Reads the order again">
        <Button>Refresh</Button>
      </Tooltip>
    </>
  );
}
```

<!-- readme-popovers-example:end -->

| Piece        | What it is                                                                | Keyboard                                                                                         |
| ------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `MenuButton` | a menu of actions (`onChoose`) and destinations (`href`, real links)      | Enter, Space or ↓ open on the first item, ↑ on the last; arrows, Home, End, letters; Escape, Tab |
| `Popover`    | a button that discloses a panel with any content, as a non-modal dialog   | the panel takes the focus; Escape gives it back; Tab out closes it                               |
| `Tooltip`    | a short text that describes one control, on `aria-describedby`            | shows with the keyboard's focus; Escape closes it                                                |
| `CopyButton` | copies `text` and says whether it could, on itself and to a screen reader | a button                                                                                         |

- A `Tooltip` is not the name of its control, holds only text and does not show on touch: put nothing a person needs
  in it. Its child must be one focusable element that passes `aria-describedby` on.
- `MenuButton`, `Popover` and `CopyButton` pass `aria-describedby` to their button, so a `Tooltip` can go around any
  of them, such as a menu button that is an icon alone.
- Escape closes only the menu, panel or tip, not a `Dialog` around it.
- `CopyButton` uses `navigator.clipboard`, which a page only has over HTTPS or on localhost; pass `copy` to use
  something else. It never says "Copied" for a copy that failed. Its `name` should contain its `label`.
- In jsdom, which has no `popover` API, a test that opens one has to stub `togglePopover` and `ResizeObserver`.

## Styles, theme and branding

Import both style sheets in this order, then the product's tokens, which override the neutral names:

```ts
import "@massivedatascope/loom-front/tokens.css";
import "@massivedatascope/loom-front/styles.css";
import "./brand/tokens.css"; // optional: brand values for the same --nt-* names
```

The token names (`--nt-color-*`, `--nt-space-*`…) are the contract; class names are not, and may change in any
version. The defaults are pure greys and system fonts, with ink for the main action and one warm brand colour that only
says where you are: the active tab, row and cell, the focus and the progress.

| To change                                                | Set                                                                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The brand: active tab, row and cell, focus and progress  | `--nt-color-brand`                                                                                                            |
| The focus ring alone                                     | `--nt-color-focus`                                                                                                            |
| Main button and links                                    | `--nt-color-accent`, `--nt-color-accent-hover`, `--nt-color-on-accent`                                                        |
| Grounds: the page, its panels, their bands               | `--nt-color-canvas`, `--nt-color-bg`, `--nt-color-surface*`, `--nt-color-scrim` behind dialogs                                |
| Informative notices                                      | `--nt-color-info`, `--nt-color-info-surface`                                                                                  |
| Faces: interface, data and titles                        | `--nt-font-family`, `--nt-font-family-mono`, `--nt-font-family-heading`                                                       |
| Corners and sizes                                        | `--nt-radius-*`, `--nt-size-*`, `--nt-font-size-*`                                                                            |
| Charts: the eight series colours, the lines and the grid | `--nt-color-series-1` to `-8`, `--nt-color-series-other`, `--nt-color-heat-1` to `-5`, `--nt-color-heat-none`, `--nt-chart-*` |

Give each colour for both themes, with `light-dark()`. The library's tests cover the contrast of its own values; a
product checks its own. `playground/brands/massivedata.css` is a whole theme, and `invented.css` changes one value.

Controls are 32 px tall, and 44 px where the pointer is a finger.

**Coming from 0.1.** No variable was removed, but the look changed: ink instead of an orange accent, capsule buttons,
an outlined danger button, text one pixel larger or more, and no box around a status bar. To keep the coloured accent:

```css
:root {
  --nt-color-accent: light-dark(#bd3812, #ff6a48);
  --nt-color-accent-hover: light-dark(#9e2f0f, #ff8a6b);
  --nt-color-on-accent: light-dark(#ffffff, #111111);
}
```

`ThemePreference` stores the theme (light, dark or the system's) behind the `PreferenceStore` port:

```ts
import { LocalStoragePreferenceStore, ThemePreference } from "@massivedatascope/loom-front/ui";

export const theme = new ThemePreference(new LocalStoragePreferenceStore(), "my-product.theme");
theme.apply(theme.load());
```

To keep the chosen theme from flashing on load, `theme.bootstrapSnippet()` returns the code of an inline `<script>`
for the `<head>`. It is constant for a given key, so under a strict Content Security Policy it is allowed by its
hash (`script-src 'sha256-…'`) or with a `nonce`, never with `unsafe-inline`. Under a CSP of `script-src 'self'`
with neither, serve that code as a file of your own instead of inline.

## Notices

A notice tells the user that something has finished or failed, without taking focus away. The product decides
which events to announce and with what text: the library ships no notice text and never raises notices on its own.

<!-- readme-notices-example:start -->

```tsx
import { NoticeCenter } from "@massivedatascope/loom-front/core";
import { Button, NoticeRegion } from "@massivedatascope/loom-front/ui";

export const notices = new NoticeCenter();

export function App() {
  return (
    <>
      <Button onClick={() => notices.notify({ tone: "success", title: "Export ready" })}>Export</Button>
      <NoticeRegion center={notices} />
    </>
  );
}
```

<!-- readme-notices-example:end -->

This block is `tests/docs/readme-notices-example.tsx`, which `tests/docs/readme-notices-example.test.tsx` mounts
and checks.

- **The center.** `NoticeCenter` owns the queue. It does not need React: create it once where the product is
  composed, and any code can call `notify`, `dismiss` or `clear`. Calling `notify` with an `id` already in the
  queue updates that notice in place.
- **One region per center.** Mount `NoticeRegion` once, before the first notice. A second region on the same
  center renders nothing, and takes over if the first one unmounts.
- **Tones and expiry.** `info` and `success` notices dismiss themselves after 6 s (`defaultDurationMs` or
  `durationMs`, never less than 5 s). `warning`, `error` and any notice with an action stay until someone closes
  them. Only `error` interrupts the screen reader.
- **Time to read.** The timer pauses while the pointer or focus is in the region, while the tab is hidden, while a
  modal dialog is open, and while no region is mounted. A notice that arrives while a modal dialog is open waits
  and appears once the dialog closes.
- **Limit.** At most `maxVisible` notices are shown (3 by default). The rest wait and appear in order.
- **Keyboard.** `F8` on its own, without Ctrl, Alt or Meta and with no modal dialog open, moves focus to the most
  recent notice (change it with the `hotkey` prop). `Escape` closes the focused notice and does not reach the
  page's shortcuts. When a notice closes, focus moves to the next notice or returns to where it was.
- **Mobile.** The region keeps clear of the device's safe area (the notch, the home indicator), and never sits
  closer to the edges than usual. For the browser to report those insets, the host page must declare
  `viewport-fit=cover`:
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. Without it the insets
  are 0 and the region behaves as on desktop. Where the pointer is a finger (`pointer: coarse`), the close button
  and the action are at least 44 px (`--nt-size-touch`).
- **Action.** `action: { label, onSelect }` adds a button. Activating it calls `onSelect` and closes the notice;
  if `onSelect` throws, the notice stays open.

The region's labels default to English (`DEFAULT_NOTICE_LABELS`) and are replaced with the `labels` prop:
`region` ("Notifications"), `close` ("Close"), `tones` (the name of each tone) and `announce`, the function that
composes what the screen reader hears ("tone: title. detail" by default), because word order and punctuation
change from language to language:

```tsx
<NoticeRegion
  center={notices}
  labels={{
    region: t("notices.region"),
    close: t("notices.close"),
    tones: { info: t("tone.info"), success: t("tone.success"), warning: t("tone.warning"), error: t("tone.error") },
    announce: (tone, title, detail) =>
      detail === undefined
        ? t("notices.announce", { tone, title })
        : t("notices.announceWithDetail", { tone, title, detail }),
  }}
/>
```

### Notices from the server

`EventNotices` (`live`) turns the events of a channel into notices. The product writes the text, or answers `null` when
an event deserves none:

<!-- readme-server-notices-example:start -->

```tsx
import { NoticeCenter } from "@massivedatascope/loom-front/core";
import { EventNotices, type ServerEventSource, type SystemNotifier } from "@massivedatascope/loom-front/live";
import { Button } from "@massivedatascope/loom-front/ui";

export const notices = new NoticeCenter();

export function announceJobs(channel: ServerEventSource, system: SystemNotifier) {
  return new EventNotices({
    channel,
    center: notices,
    system,
    toNotice: (event) => {
      if (event.type !== "job.finished") return null;
      const job = JSON.parse(event.data) as { id: string; name: string };
      return {
        key: `job-${job.id}`,
        tone: "success",
        title: `${job.name} has finished`,
        systemText: "A job has finished", // It may show on a locked screen: no names.
      };
    },
    onProblem: (problem) => console.error(problem),
  });
}

export function AllowNotifications({ system }: { system: SystemNotifier }) {
  return <Button onClick={() => system.requestPermission()}>Notify me outside this page</Button>;
}
```

<!-- readme-server-notices-example:end -->

This block is `tests/docs/readme-server-notices-example.tsx`, which its test runs. In the browser, `channel` is an
`EventChannel` and `system` a `WebSystemNotifier`.

- **Once.** The same `key`, or the same event `id` when there is no key, never notifies twice in a page, even if the
  first notice was closed.
- **Errors.** If `toNotice` throws, the error goes to `onProblem` and the channel goes on.
- **Outside the page.** A notification of the operating system shows only with a `systemText`, with permission and while
  the page is hidden. Nothing asks for permission on its own: call `requestPermission()` from a click. Clicking the
  notification brings back the page that raised it, and never opens an address the server sent.
- **Where it cannot.** `permission` is `unavailable` without HTTPS and in browsers that lack it. Chrome on Android
  refuses this kind of notification, so there the notice shows only inside the page.

## Locale-aware values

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
- **Copy and detail are exact.** `fullText()` always returns the locale-independent text (`1234.5`, ISO 8601 in
  UTC), whether or not the cell is truncated.
- **Errors.** An invalid `locale` or `timeZone` throws a `RangeError` on construction, and the message names
  which one.
- **Cost.** The `Intl` formatters are built once (decimals, once per scale), not per cell.

This does not translate any text: text still arrives through injected labels, as everywhere else in the library.
Formatting counts and sizes ("1,234 rows", "2.5 MB") is left to the product.

## Where state lives in a product

The library already holds the state of what is hard to get right: a session, a live channel and a query, each an
object outside React that a component reads with `useSyncExternalStore`. For the rest of a product:

| State                                                      | Where it lives                                        |
| ---------------------------------------------------------- | ----------------------------------------------------- |
| Data from the server                                       | The data layer, never copied into `useState`          |
| Filters, the open tab, the page                            | The URL, so that a link and the back button keep them |
| Open or closed, a half-written text                        | `useState`, in the lowest component that needs it     |
| A process with steps, such as a wizard, an upload          | `useReducer`, with one type for each state            |
| A process with a server, timers or several tabs of its own | An object outside React, as `Session` is              |
| States that really run in parallel or inside others        | A state machine library, in that product              |

Write each state with only the data it has, so that TypeScript refuses the ones that never happen:

```ts
type Upload =
  | { kind: "idle" }
  | { kind: "sending"; percent: number }
  | { kind: "failed"; reason: string }
  | { kind: "done"; url: string };
```

`SessionSnapshot`, `ChannelSnapshot` and `QueryExecution` are written this way: checking `state` (or `kind`) is enough
to know which of the other fields are there.

## Testing your adapters

Each port a consumer implements has a contract suite in `@massivedatascope/loom-front/testing/vitest`: the same
rules the library's own adapters and doubles pass, packaged as a function you call from a Vitest test with a factory
for your adapter. The in-memory doubles live in `@massivedatascope/loom-front/testing`, which does not need Vitest.

| Port                        | Contract suite                                                       | In-memory double              |
| --------------------------- | -------------------------------------------------------------------- | ----------------------------- |
| `TokenSource` (bearer mode) | `describeTokenSourceContract(name, (token) => source)`               | `MemoryTokenSource`           |
| `CsrfTokenSource`           | `describeCsrfTokenSourceContract(name, (token) => source)`           | `MemoryCsrfTokenSource`       |
| `PreferenceStore`           | `describePreferenceStoreContract(name, () => store)`                 | `MemoryPreferenceStore`       |
| `TabularSource`             | `describeTabularSourceContract(name, (columns) => harness)`          | `JsonTable`, which has no IO  |
| `OpenEventStream`           | `describeEventStreamContract(name, (scenario) => harness)`           | `MemoryEventStream`           |
| `SystemNotifier`            | `describeSystemNotifierContract(name, (scenario) => harness)`        | `MemorySystemNotifier`        |
| `ArrowQueryTransport`       | `describeArrowQueryTransportContract(name, (scenario) => transport)` | `ScriptedArrowQueryTransport` |
| `SessionGateway`            | `describeSessionGatewayContract(name, (scenario) => harness)`        | `MemorySessionGateway`        |
| `SessionTabs`               | `describeSessionTabsContract(name, () => harness)`                   | `MemorySessionTabs`           |
| `SessionClock`              | `describeSessionClockContract(name, () => harness)`                  | `MemorySessionClock`          |
| `PersonActivity`            | `describePersonActivityContract(name, () => harness)`                | `MemoryPersonActivity`        |

A custom `PreferenceStore` over `sessionStorage`, checked by its contract suite:

<!-- readme-testing-example:start -->

```ts
import { beforeEach } from "vitest";
import { describePreferenceStoreContract } from "@massivedatascope/loom-front/testing/vitest";
import { SessionStoragePreferenceStore } from "./session-storage-preference-store";

beforeEach(() => sessionStorage.clear());

describePreferenceStoreContract("SessionStoragePreferenceStore", () => new SessionStoragePreferenceStore());
```

<!-- readme-testing-example:end -->

This block is `tests/docs/readme-testing-example.test.ts`, which runs with the rest of the tests.

The Arrow transport suite passes a `TransportScenario` to your factory:

- the expected request (`request`: the SQL and `maxRows`) and the id the server assigns (`queryId`);
- the schema, the batches and the final status;
- optionally, after how many batches the stream breaks (`failAfter`).

The factory wires your transport to a fake server that serves that scenario on your routes. The server responds
**only** to that request and that id and rejects anything else, so the suite checks that your transport sends the SQL,
the limit and the id it receives, including in `cancel`, which must reject when the server rejects it (its caller
ignores that failure, but the transport must not swallow it). The suite also checks the schema, the batch order,
cancellation through an `AbortSignal` (in `start`, mid-stream and in `status`), a broken stream and the status
once the stream has been read. Each case times out after 2 s, so a stream that never ends fails instead of
hanging the run.

The doubles also let you test your screens without a network. `ScriptedArrowQueryTransport<TStatus>` accepts the
product's own status and, through its options, holds starts (`holdStarts`, released by `releaseStart()`) and
streams (`holdStreams`). Each open stream is kept in `transport.streams`, and the test drives it with
`streams[i].emit(batch)`, `fail(error)` and `end()` to stage whatever race it needs.

The `testing/vitest` entry point imports `vitest`, so only tests load it: no production entry point imports it. In an
npm workspaces monorepo where loom-front is hoisted to the root and `vitest` is installed in the application package,
`testing/vitest.js` cannot resolve `vitest`. Fix it by letting Vitest process the library:

```ts
// The application's vite.config.ts (or vitest.config.ts)
export default defineConfig({
  test: { server: { deps: { inline: ["@massivedatascope/loom-front"] } } },
});
```

## Security

To report a vulnerability, see [SECURITY.md](https://github.com/MassiveDataScope/loom-front/blob/master/SECURITY.md).
What follows summarizes the security design.

### BFF mode (recommended)

- The browser never holds access or refresh tokens, only the BFF's session cookie, with the `__Host-` prefix,
  `HttpOnly`, `Secure` and `SameSite=Lax` or `Strict`. The BFF runs OAuth as a confidential client.
- Configure `LoomClient` without a `tokenSource`, with `credentials: "same-origin"` (the default).
- CSRF protection uses the signed double-submit cookie pattern: the BFF issues `__Host-loom-csrf`, readable by
  JavaScript and bound to the session with an HMAC; `CookieCsrfTokenSource` reads it and `LoomClient` sends it in
  `X-CSRF-Token`, only on POST, PUT, PATCH and DELETE, and only to the same origin.
- With a [session](#session), the CSRF source of its client is the `CookieSessionGateway`, built over
  `CookieCsrfTokenSource`. It serves the value of the account on screen and compares it with the cookie, so a tab
  notices that the cookie is now another session's. The source is required: without it the tab cannot tell, and
  requests and sign-out go out as whoever the cookie says.

Without a session:

```ts
const client = new LoomClient<paths>({ baseUrl: "/api/v1", csrf: { source: new CookieCsrfTokenSource() } });
```

### Bearer mode (no BFF)

- Authorization Code with PKCE S256 (RFC 9700), never the implicit flow. The consumer implements it in its
  `TokenSource`, with its identity provider's OIDC library: loom-front neither implements OAuth nor stores tokens.
- The token lives in memory only: never in `localStorage`, `sessionStorage`, IndexedDB, a JavaScript-readable
  cookie or the URL. `TokenSource.loadToken()` is called on every request.
- No CSRF token: the browser never adds `Authorization` on its own.

### What `LoomClient` guarantees

- The token and the CSRF token travel only to the origin of `baseUrl`, compared with the WHATWG URL algorithm on
  the resolved URL, never with text patterns (the lesson of Angular's CVE-2025-66035).
- A request carrying a credential or a CSRF token never follows a redirect, whether `LoomClient` or the caller
  configured it.
- A path parameter that is not a primitive (or an array of primitives), that is empty or holds an empty item,
  or that would end up as `.` or `..` (including the encoded `%2e`), is rejected with `invalid_path_parameter`:
  it would turn the request into a different route.
- A `baseUrl` with a query, a fragment or embedded credentials is rejected when the client is constructed.
- A token that is not a well-formed header token is not sent (`credentials_unavailable`).
- Errors carry no secrets: `ApiError` does not copy request headers, and a `TokenSource` or `CsrfTokenSource`
  failure is reported without its cause.
- An error body is read up to 64 KiB at most; `Retry-After` is accepted only when it matches its grammar, and up
  to one day.
- `http:` is accepted for trusted internal networks (a VPC); anywhere else the token must travel over `https:`
  (RFC 6750 §5.3). In BFF mode over `http:` there is no `__Host-` cookie (it requires `Secure`), so state-changing
  requests fail closed: dropping the prefix is not the fix.

Limits worth knowing:

- The boundary is the origin, not the base path: every path on the origin of `baseUrl` receives the token. Give
  the API its own origin instead of sharing a host with other services behind a path-based load balancer.
- The guarantees hold while requests use the client's `fetch` and `pathSerializer`; overriding either per request
  (an `openapi-fetch` option) bypasses them.
- `ApiError.fields` filters prototype keys at the first level only: if you deep-merge it, use a function that
  ignores `__proto__`.
- `openapi-fetch` is pinned to an exact version because the guards depend on its behavior: every upgrade is
  reviewed as a security change.

The linter forbids `eval`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML` and the other HTML sinks,
IndexedDB and Cache Storage, browser storage outside `ui/preference-store.ts`, and `document.cookie` outside
`http/cookie-csrf-token-source.ts`. It is a guardrail, not a boundary: code review is still required.

### What the server must do

- Headers: a CSP without `unsafe-inline` or `unsafe-eval`, `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `frame-ancestors`.
- BFF: compare the CSRF cookie with the CSRF header (an HMAC bound to the session), and reject state-changing
  methods that arrive with `Sec-Fetch-Site: cross-site`.
- Short-lived tokens, revoked on sign-out.

For a [session](#session), in both modes:

- 401 only when the credential is missing or no longer valid, with `WWW-Authenticate` carrying
  `error="invalid_token"`: without it a refused command is not repeated. 403 for a missing permission. 503 when the
  session cannot be checked, never 401.
- Sign-out is idempotent, succeeds for a session that had already expired, and closes the identity provider's session
  too.
- Live connections are closed when their session ends.

With a cookie, also:

- Set the session cookie and the CSRF cookie in the same response.
- Sign the CSRF value and bind it to the session. Require it on every change, sign-out included; answer a mismatch
  with 403 and the code `csrf_rejected` before anything runs.
- Reading the account is `no-store`, and restores the same CSRF value if its cookie was lost.
- Same site and no CORS. Require `Sec-Fetch-Site: same-origin` or a matching `Origin` on changes, signing in
  included.
- If sign-out sends `Clear-Site-Data`, limit it to `"cache"`: `"storage"` would wipe preferences, and `"cookies"`
  other products' cookies.

### Traceability

| Control                                                                                                                     | ISO/IEC 27001:2022 Annex A | OWASP / IETF                                                       |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| BFF or PKCE, never the implicit flow                                                                                        | 8.5                        | RFC 9700; OAuth 2.0 for Browser-Based Apps                         |
| Token in memory only, sent only to its origin, never in the URL, no redirects                                               | 8.5, 8.24                  | ASVS (tokens, web front end); Session Management Cheat Sheet       |
| Rejection of non-primitive or `.`/`..` path parameters, of a `baseUrl` with a query or credentials, and of malformed tokens | 8.9, 8.26, 8.28            | ASVS (input validation); OWASP Top 10 A01, A05                     |
| CSRF: signed double-submit cookie in BFF mode; none needed in bearer mode                                                   | 8.26, 8.28                 | CSRF Prevention Cheat Sheet (signed double-submit, Fetch Metadata) |
| Errors without secrets; bounded error bodies                                                                                | 8.28                       | ASVS (error handling, resources)                                   |
| No dynamic HTML or JavaScript; CSP-compatible                                                                               | 8.26, 8.28                 | ASVS (web front end); Content Security Policy Cheat Sheet          |
| Dependency audit, lockfile, actions pinned by SHA                                                                           | 8.25, 8.28                 | ASVS (configuration and dependencies)                              |
| Security review before release                                                                                              | 8.25, 8.29                 | —                                                                  |

## Contributing

Contributions are welcome. [CONTRIBUTING.md](https://github.com/MassiveDataScope/loom-front/blob/master/CONTRIBUTING.md)
explains how to set up the project, run the checks and follow the code rules.

## License

[Apache-2.0](https://github.com/MassiveDataScope/loom-front/blob/master/LICENSE)
