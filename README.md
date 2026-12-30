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

| Subpath                    | Provides                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Requires                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `core`                     | `ApiError` (the only error screens see), `Violation`, the `TokenSource` and `CsrfTokenSource` ports, `CLIENT_ERROR_CODES`, `SignInFailure`; `NoticeCenter` and `Notice`, the notice queue (see [Notices](https://github.com/MassiveDataScope/loom-front/blob/master/docs/notices.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | nothing                                                                 |
| `http`                     | `LoomClient<Paths>` over `openapi-fetch`, with safe credential handling (see [Security](https://github.com/MassiveDataScope/loom-front/blob/master/docs/security.md)); `CookieCsrfTokenSource`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `openapi-fetch` (installed as a dependency)                             |
| `arrow`                    | `ArrowStreamReader`, `ResultBuffer`, `CellFormatter`, the `ArrowQueryTransport` port and `ArrowQueryController`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `apache-arrow` ^18.1                                                    |
| `data`                     | `TabularSource`, the one way the grid reads rows, `JsonTable`, its source for JSON rows (see [Rows from JSON or Arrow](https://github.com/MassiveDataScope/loom-front/blob/master/docs/rows.md)), `LiveTable`, for rows that keep arriving, and `CsvDocument`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | nothing                                                                 |
| `live`                     | `EventChannel`, a reconnecting Server-Sent Events channel (see [Live data](https://github.com/MassiveDataScope/loom-front/blob/master/docs/live.md)); `EventNotices` and `WebSystemNotifier` (see [Notices from the server](https://github.com/MassiveDataScope/loom-front/blob/master/docs/notices.md#notices-from-the-server))                                                                                                                                                                                                                                                                                                                                                                                                                            | nothing                                                                 |
| `session`                  | `Session`, `CookieSessionGateway`, `TokenSessionGateway`, `WebSessionTabs`, `ReturnPath`; `SessionExpiry`, the closing warning, with `WebPersonActivity` and the `SessionClock` and `PersonActivity` ports (see [Session](https://github.com/MassiveDataScope/loom-front/blob/master/docs/session.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                      | nothing                                                                 |
| `react`                    | `useQuerySession`, `useSession`, `useSessionExpiry`; `Can`, which shows its children to a role (see [CSV download and roles](https://github.com/MassiveDataScope/loom-front/blob/master/docs/csv-and-roles.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `react` ^19                                                             |
| `query`                    | `QueryStore`, `useRead`, `useCommand` and `QueryView`: one request for each piece of data, commands sent once (see [Reading and sending](https://github.com/MassiveDataScope/loom-front/blob/master/docs/query.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `react` ^19, `@tanstack/react-query` ^5.108.9                           |
| `ui`                       | Accessible components (`Button`, `Dialog`, `Tabs`, `ErrorNotice`, `NoticeRegion`, `TypeBadge`, `Icon`…), `DataTable`, `BulkActions`, `Pagination`, `CursorPagination`, `FacetList`, `FilterTags` (see [Tables and listings](https://github.com/MassiveDataScope/loom-front/blob/master/docs/tables.md)), `Column`/`ColumnType`, `ThemePreference`; `SignInError`, `AccountMenu`, `AccessDenied`, `SessionExpiryDialog`; `ErrorBoundary`; `Form`, its fields and `ConfirmDialog` (see [Forms and dates](https://github.com/MassiveDataScope/loom-front/blob/master/docs/forms.md)); `MenuButton`, `Popover`, `Tooltip` and `CopyButton` (see [Menus, panels, tips and copying](https://github.com/MassiveDataScope/loom-front/blob/master/docs/popovers.md)) | `react` ^19                                                             |
| `grid`                     | `ResultsGrid`, a virtualized table over any `TabularSource`; `CsvButton`, which downloads its rows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `react` ^19, `@tanstack/react-virtual` ^3.14                            |
| `charts`                   | `LineChart`, `AreaChart`, `BarChart`, `RangeChart`, `Histogram`, `ScatterChart`, `Heatmap` and `StateTimeline` over any `TabularSource`, and `Figure` (see [Charts](https://github.com/MassiveDataScope/loom-front/blob/master/docs/charts.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `react` ^19, `@tanstack/charts` ^1.5.1, `@tanstack/react-virtual` ^3.14 |
| `testing`                  | In-memory doubles of the ports a consumer implements, for any test runner (see [Testing your adapters](https://github.com/MassiveDataScope/loom-front/blob/master/docs/testing.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `apache-arrow` ^18.1 for `ScriptedArrowQueryTransport`                  |
| `testing/vitest`           | Contract suites for those ports, run from Vitest                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `vitest` ^4, `apache-arrow` ^18.1                                       |
| `tokens.css`, `styles.css` | Neutral design tokens and the component styles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | —                                                                       |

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

## Guides

[Find a guide by what you want to do](https://github.com/MassiveDataScope/loom-front/blob/master/docs/README.md), or by topic:

- [Requests and failures](https://github.com/MassiveDataScope/loom-front/blob/master/docs/http.md): a time limit, and a screen that fails.
- [Rows from JSON or Arrow](https://github.com/MassiveDataScope/loom-front/blob/master/docs/rows.md): the rows of a grid and the status of a query.
- [Tables and listings](https://github.com/MassiveDataScope/loom-front/blob/master/docs/tables.md): paged, ordered and filtered lists.
- [CSV download and roles](https://github.com/MassiveDataScope/loom-front/blob/master/docs/csv-and-roles.md): rows as a file, and actions by role.
- [Charts](https://github.com/MassiveDataScope/loom-front/blob/master/docs/charts.md): the charts, their images and their spans.
- [Live data](https://github.com/MassiveDataScope/loom-front/blob/master/docs/live.md): rows that keep arriving.
- [Reading and sending](https://github.com/MassiveDataScope/loom-front/blob/master/docs/query.md): one request for each piece of data.
- [Forms and dates](https://github.com/MassiveDataScope/loom-front/blob/master/docs/forms.md): controls and what the server refused.
- [Session](https://github.com/MassiveDataScope/loom-front/blob/master/docs/session.md): signing in, signing out and expiry.
- [Menus, panels, tips and copying](https://github.com/MassiveDataScope/loom-front/blob/master/docs/popovers.md): what opens over the page.
- [Building blocks](https://github.com/MassiveDataScope/loom-front/blob/master/docs/building-blocks.md): panels, tabs, links and marks.
- [Styles, theme and branding](https://github.com/MassiveDataScope/loom-front/blob/master/docs/styles.md): tokens and themes.
- [Notices](https://github.com/MassiveDataScope/loom-front/blob/master/docs/notices.md): what has finished or failed.
- [Locale-aware values](https://github.com/MassiveDataScope/loom-front/blob/master/docs/locale.md): numbers and dates in the reader's language.
- [Where state lives in a product](https://github.com/MassiveDataScope/loom-front/blob/master/docs/product-state.md): which state goes where.
- [Testing your adapters](https://github.com/MassiveDataScope/loom-front/blob/master/docs/testing.md): contract suites and doubles.
- [Security](https://github.com/MassiveDataScope/loom-front/blob/master/docs/security.md): credentials, the server's part and traceability.

The installed package carries these guides for its own version, from
`node_modules/@massivedatascope/loom-front/docs/README.md`, and a skill for coding agents in
`node_modules/@massivedatascope/loom-front/skills/loom-front/SKILL.md`: link or copy it where your agent looks.

## Security

`LoomClient` sends a credential only to the origin of its `baseUrl`, and no request with one follows a redirect. The
[security guide](https://github.com/MassiveDataScope/loom-front/blob/master/docs/security.md) describes both modes, their limits and what your server must do. To report a
vulnerability, see [SECURITY.md](https://github.com/MassiveDataScope/loom-front/blob/master/SECURITY.md).

## Contributing

Contributions are welcome. [CONTRIBUTING.md](https://github.com/MassiveDataScope/loom-front/blob/master/CONTRIBUTING.md)
explains how to set up the project, run the checks and follow the code rules.

## License

[Apache-2.0](https://github.com/MassiveDataScope/loom-front/blob/master/LICENSE)
