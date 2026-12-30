import { readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { SourceTree } from "../support/source-tree";

/** Constitution III: the only reasons a function may live outside an owner. */
export const LOOSE_FUNCTION_MOTIVES = ["pure", "framework", "composition"] as const;
export type LooseFunctionMotive = (typeof LOOSE_FUNCTION_MOTIVES)[number];

export interface AllowedLooseFunction {
  /** Path from the repository root, with forward slashes. */
  readonly file: string;
  readonly name: string;
  readonly motive: LooseFunctionMotive;
  readonly why: string;
}

/**
 * Module-level functions allowed outside a class, each with its motive (constitution III).
 * A component (a function returning JSX) or a hook (one calling a hook) in `src/react`, `src/ui`, `src/grid`,
 * `src/charts`, `src/query`, `tests/` or `playground/` needs no entry.
 */
export const ALLOWED_LOOSE_FUNCTIONS: readonly AllowedLooseFunction[] = [
  {
    file: "tests/unit/live/recent-event-ids.test.ts",
    name: "filled",
    motive: "pure",
    why: "test data: the ids it has already seen, from a count",
  },
  {
    file: "tests/unit/live/stream-answer.test.ts",
    name: "answer",
    motive: "pure",
    why: "test data: an answer from a status and headers",
  },
  {
    file: "src/data/cell-value.ts",
    name: "NULL_CELL.fullText",
    motive: "pure",
    why: "the CellValue contract's fullText of the one shared NULL cell: returns a constant",
  },
  {
    file: "src/data/cell-value.ts",
    name: "shortenedText",
    motive: "pure",
    why: "cuts a string at a length",
  },
  {
    file: "src/testing/vitest/tabular-source.contract.ts",
    name: "describeTabularSourceContract",
    motive: "framework",
    why: "registers a Vitest contract battery any TabularSource runs",
  },
  {
    file: "src/testing/vitest/session-gateway.contract.ts",
    name: "describeSessionGatewayContract",
    motive: "framework",
    why: "registers a Vitest contract battery any SessionGateway runs",
  },
  {
    file: "src/testing/vitest/session-tabs.contract.ts",
    name: "describeSessionTabsContract",
    motive: "framework",
    why: "registers a Vitest contract battery any SessionTabs runs",
  },
  {
    file: "src/testing/vitest/system-notifier.contract.ts",
    name: "describeSystemNotifierContract",
    motive: "framework",
    why: "registers a Vitest contract battery any SystemNotifier runs",
  },
  {
    file: "src/grid/use-grid-viewport.ts",
    name: "keepMounted",
    motive: "framework",
    why: "builds the rangeExtractor callback @tanstack/react-virtual asks for",
  },
  {
    file: "src/testing/vitest/arrow-query-transport.contract.ts",
    name: "describeArrowQueryTransportContract",
    motive: "framework",
    why: "registers a Vitest contract battery a consumer runs against its own ArrowQueryTransport",
  },
  {
    file: "src/testing/vitest/csrf-token-source.contract.ts",
    name: "describeCsrfTokenSourceContract",
    motive: "framework",
    why: "registers a Vitest contract battery any CsrfTokenSource runs",
  },
  {
    file: "src/testing/vitest/preference-store.contract.ts",
    name: "describePreferenceStoreContract",
    motive: "framework",
    why: "registers a Vitest contract battery any PreferenceStore runs",
  },
  {
    file: "src/testing/vitest/event-stream.contract.ts",
    name: "describeEventStreamContract",
    motive: "framework",
    why: "registers a Vitest contract battery any OpenEventStream runs",
  },
  {
    file: "tests/docs/readme-pages-example.tsx",
    name: "bikes",
    motive: "composition",
    why: "the consumer's composition: how one of its pages is read from its server",
  },
  {
    file: "tests/docs/readme-query-example.tsx",
    name: "bike",
    motive: "composition",
    why: "the consumer's composition: how one of its reads asks its server",
  },
  {
    file: "tests/e2e/query-lab/main.tsx",
    name: "detail.load",
    motive: "framework",
    why: "the load a Read asks for: answers the lab's one request",
  },
  {
    file: "tests/unit/query/QueryView.test.tsx",
    name: "view",
    motive: "framework",
    why: "renders a QueryView of a state with Testing Library",
  },
  {
    file: "tests/unit/query/QueryView.test.tsx",
    name: "failed",
    motive: "pure",
    why: "a failed ReadState of an error",
  },
  {
    file: "tests/unit/query/keep-previous.test.tsx",
    name: "retry",
    motive: "framework",
    why: "Testing Library step: clicks the probe's retry inside act",
  },
  {
    file: "tests/unit/query/use-command.test.tsx",
    name: "click",
    motive: "framework",
    why: "Testing Library step: clicks a text inside act",
  },
  {
    file: "tests/unit/query/use-read.test.tsx",
    name: "five",
    motive: "pure",
    why: "five elements reading the same key",
  },
  {
    file: "src/query/use-read.ts",
    name: "readStateOf",
    motive: "pure",
    why: "reads TanStack's own query state as a ReadState",
  },
  {
    file: "src/ui/class-names.ts",
    name: "classNames",
    motive: "pure",
    why: "joins class name strings, skipping empty ones",
  },
  {
    file: "src/ui/notice-labels.ts",
    name: "DEFAULT_NOTICE_LABELS.announce",
    motive: "pure",
    why: "the English wording of a notice's announcement, a label the consumer replaces: joins three strings",
  },
  {
    file: "src/ui/own-text.ts",
    name: "ownText",
    motive: "pure",
    why: "reads an own property of a product's table of texts",
  },
  {
    file: "src/ui/session-labels.ts",
    name: "DEFAULT_SIGN_IN_ERROR_LABELS.tooManyAttempts",
    motive: "pure",
    why: "default English text the consumer replaces: the wait after too many attempts",
  },
  {
    file: "src/ui/session-labels.ts",
    name: "DEFAULT_ACCOUNT_MENU_LABELS.moreRoles",
    motive: "pure",
    why: "default English text the consumer replaces: how many roles are not shown",
  },
  {
    file: "src/ui/session-labels.ts",
    name: "DEFAULT_SESSION_EXPIRY_LABELS.minutes",
    motive: "pure",
    why: "default English text the consumer replaces: a number of minutes",
  },
  {
    file: "src/ui/session-labels.ts",
    name: "DEFAULT_SESSION_EXPIRY_LABELS.seconds",
    motive: "pure",
    why: "default English text the consumer replaces: a number of seconds",
  },
  {
    file: "src/ui/session-labels.ts",
    name: "DEFAULT_SESSION_EXPIRY_LABELS.timeLeft",
    motive: "pure",
    why: "default English text the consumer replaces: the sentence around a duration",
  },
  {
    file: "src/testing/vitest/session-clock.contract.ts",
    name: "describeSessionClockContract",
    motive: "framework",
    why: "registers a Vitest contract battery any SessionClock runs",
  },
  {
    file: "src/testing/vitest/person-activity.contract.ts",
    name: "describePersonActivityContract",
    motive: "framework",
    why: "registers a Vitest contract battery any PersonActivity runs",
  },
  // Tests and playground: fixtures, builders and runner steps; anything with state of its own is a class.
  {
    file: "tests/contract/arrow.test.ts",
    name: "responseFromChunks",
    motive: "pure",
    why: "a Response streaming bytes in fixed-size chunks",
  },
  {
    file: "tests/contract/arrow.test.ts",
    name: "collect",
    motive: "composition",
    why: "opens a reader on a response and drains its batches",
  },
  {
    file: "tests/contract/arrow.test.ts",
    name: "responseFromParts",
    motive: "pure",
    why: "a Response streaming the given byte parts",
  },
  {
    file: "tests/contract/arrow.test.ts",
    name: "randomParts",
    motive: "pure",
    why: "splits bytes at seeded random points",
  },
  {
    file: "tests/contract/arrow.test.ts",
    name: "twoBatchStream",
    motive: "pure",
    why: "the IPC bytes of a fixed two-batch table",
  },
  {
    file: "tests/contract/arrow.test.ts",
    name: "ids",
    motive: "pure",
    why: "the id column of decoded batches",
  },
  {
    file: "tests/contract/boundaries.test.ts",
    name: "restrictedImports",
    motive: "framework",
    why: "lints a snippet with ESLint (foreign API) and keeps one rule's messages",
  },
  {
    file: "tests/contract/boundaries.test.ts",
    name: "importOf",
    motive: "pure",
    why: "the source of a value import from a specifier",
  },
  {
    file: "tests/contract/boundaries.test.ts",
    name: "typeImportOf",
    motive: "pure",
    why: "the source of a type-only import from a specifier",
  },
  {
    file: "tests/contract/batch-sink.contract.ts",
    name: "describeBatchSinkContract",
    motive: "framework",
    why: "registers a Vitest contract battery the BatchSink double and ResultBuffer run",
  },
  {
    file: "src/testing/vitest/token-source.contract.ts",
    name: "describeTokenSourceContract",
    motive: "framework",
    why: "registers a Vitest contract battery any TokenSource runs",
  },
  {
    file: "tests/contract/security-lint.test.ts",
    name: "securityFindings",
    motive: "framework",
    why: "lints a snippet with ESLint (foreign API) and keeps the security rules' messages",
  },
  {
    file: "tests/contract/typed-lint.test.ts",
    name: "findings",
    motive: "framework",
    why: "lints a snippet with ESLint (foreign API) and keeps the names of the rules it breaks",
  },
  {
    file: "tests/contract/dist.test.ts",
    name: "diagnosticsFor",
    motive: "framework",
    why: "type-checks the consumer fixture with the TypeScript compiler API",
  },
  {
    file: "tests/e2e/grid.spec.ts",
    name: "grid",
    motive: "framework",
    why: "the grid locator of a Playwright page",
  },
  {
    file: "tests/e2e/grid.spec.ts",
    name: "loadAll",
    motive: "framework",
    why: "Playwright step: streams the whole demo result",
  },
  {
    file: "tests/e2e/grid.spec.ts",
    name: "settle",
    motive: "framework",
    why: "Playwright step: waits two frames for virtualization",
  },
  {
    file: "tests/e2e/grid.spec.ts",
    name: "scrollTo",
    motive: "framework",
    why: "Playwright step: scrolls the grid to an offset",
  },
  {
    file: "tests/unit/ui/NoticeRegion.test.tsx",
    name: "hasOpenDialog",
    motive: "framework",
    why: "the modalDetector seam of NoticeRegion: stands in for `dialog:modal`, which jsdom cannot query",
  },
  {
    file: "tests/support/jsdom-layout.ts",
    name: "stubJsdomLayout",
    motive: "framework",
    why: "stubs jsdom's layout getters for the test environment",
  },
  {
    file: "tests/support/keyboard.ts",
    name: "tabKeys",
    motive: "pure",
    why: "the keys that reach every control, by browser name",
  },
  {
    file: "tests/support/test-vectors.ts",
    name: "decimalWords",
    motive: "pure",
    why: "the 32-bit words of an unscaled decimal",
  },
  {
    file: "tests/support/test-vectors.ts",
    name: "decimalVector",
    motive: "pure",
    why: "an Arrow decimal vector from unscaled values",
  },
  {
    file: "tests/support/test-vectors.ts",
    name: "timestampVector",
    motive: "pure",
    why: "an Arrow timestamp vector from raw values",
  },
  {
    file: "tests/support/test-vectors.ts",
    name: "mulberry32",
    motive: "pure",
    why: "a seeded pseudo-random generator",
  },
  {
    file: "tests/support/test-vectors.ts",
    name: "recordBatchOf",
    motive: "pure",
    why: "the single record batch of a table built from arrays",
  },
  {
    file: "tests/unit/arrow/cell-formatter.test.ts",
    name: "formatCell",
    motive: "pure",
    why: "formats one cell with a fresh formatter",
  },
  {
    file: "tests/unit/arrow/query-controller.test.ts",
    name: "batch",
    motive: "pure",
    why: "a one-row batch tagged with an id",
  },
  {
    file: "tests/unit/arrow/query-controller.test.ts",
    name: "deferred",
    motive: "framework",
    why: "Promise.withResolvers, which ES2022 lacks",
  },
  {
    file: "tests/unit/arrow/query-controller.test.ts",
    name: "named",
    motive: "pure",
    why: "an Error with a given name, as fetch's AbortError",
  },
  {
    file: "tests/unit/arrow/query-controller.test.ts",
    name: "flush",
    motive: "framework",
    why: "yields one macrotask so pending continuations run",
  },
  {
    file: "tests/unit/arrow/result-buffer.test.ts",
    name: "batchOf",
    motive: "pure",
    why: "a batch of int64 ids",
  },
  {
    file: "tests/unit/grid/ResultsGrid.test.tsx",
    name: "batchOf",
    motive: "pure",
    why: "a batch of consecutive rows",
  },
  {
    file: "tests/unit/grid/ResultsGrid.test.tsx",
    name: "filledBuffer",
    motive: "pure",
    why: "an open ResultBuffer holding a number of rows",
  },
  {
    file: "tests/docs/readme-json-example.tsx",
    name: "loadOrders",
    motive: "composition",
    why: "the consumer's composition: feeds a request's rows to its table",
  },
  {
    file: "tests/docs/readme-server-notices-example.tsx",
    name: "announceJobs",
    motive: "composition",
    why: "the consumer's composition: joins its channel to its notices",
  },
  {
    file: "tests/unit/data/json-table.test.ts",
    name: "tableOf",
    motive: "pure",
    why: "an open one-column JsonTable",
  },
  {
    file: "tests/unit/data/json-table.test.ts",
    name: "rejectionOf",
    motive: "pure",
    why: "the ApiError a table throws for some rows",
  },
  {
    file: "tests/unit/arrow/result-buffer.tabular.test.ts",
    name: "bufferOf",
    motive: "pure",
    why: "a ResultBuffer holding one column",
  },
  {
    file: "tests/unit/grid/ResultsGrid.source.test.tsx",
    name: "markupOf",
    motive: "framework",
    why: "renders the grid over a source with Testing Library and reads its markup",
  },
  {
    file: "tests/unit/grid/shown-status.test.ts",
    name: "failedWith",
    motive: "pure",
    why: "a failed execution with a client code",
  },
  {
    file: "tests/unit/http/cookie-csrf-token-source.test.ts",
    name: "withCookies",
    motive: "framework",
    why: "stubs document.cookie with Vitest",
  },
  {
    file: "tests/unit/http/http-error-response.test.ts",
    name: "json",
    motive: "pure",
    why: "a JSON Response with a status and headers",
  },
  {
    file: "tests/unit/http/loom-client-hardening.test.ts",
    name: "noContent",
    motive: "pure",
    why: "a 204 Response",
  },
  {
    file: "tests/unit/http/loom-client-hardening.test.ts",
    name: "failureOf",
    motive: "framework",
    why: "awaits a call and asserts it rejected with an ApiError",
  },
  {
    file: "tests/unit/http/loom-client-relative.test.ts",
    name: "relativeClient",
    motive: "composition",
    why: "a RecordingClient on a relative base URL with both credentials",
  },
  {
    file: "tests/unit/http/loom-client.test.ts",
    name: "recordingFetch",
    motive: "framework",
    why: "a Vitest mock fetch answering a fixed response (ported test, kept as is)",
  },
  {
    file: "tests/unit/ui/local-storage-preference-store.test.ts",
    name: "failing",
    motive: "pure",
    why: "throws the SecurityError a blocked storage throws",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.announce",
    motive: "pure",
    why: "the English wording of a point's announcement, a label the consumer replaces: joins four strings",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.formatNumber",
    motive: "pure",
    why: "the default format of an axis number, a label the consumer replaces",
  },
  {
    file: "tests/unit/charts/LineChart.test.tsx",
    name: "tableOf",
    motive: "pure",
    why: "an open JsonTable holding some rows",
  },
  {
    file: "tests/unit/charts/LineChart.test.tsx",
    name: "plot",
    motive: "framework",
    why: "the focusable plot of the rendered chart",
  },
  {
    file: "tests/unit/charts/LineChart.test.tsx",
    name: "press",
    motive: "framework",
    why: "fires a key on the plot with Testing Library",
  },
  {
    file: "tests/unit/charts/LineChart.test.tsx",
    name: "announced",
    motive: "framework",
    why: "the text of the live region",
  },
  {
    file: "tests/unit/charts/LineChart.test.tsx",
    name: "detail",
    motive: "framework",
    why: "the detail box, if shown",
  },
  {
    file: "tests/unit/charts/LineChart.test.tsx",
    name: "latest",
    motive: "framework",
    why: "the last drawing the engine double recorded",
  },
  {
    file: "tests/unit/charts/canvas-plot.test.tsx",
    name: "content",
    motive: "pure",
    why: "what a plot draws, with the parts a case changes",
  },
  {
    file: "tests/unit/charts/canvas-plot.test.tsx",
    name: "mounted",
    motive: "framework",
    why: "puts a plot in the document and gives what it handed the engine",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.interval",
    motive: "pure",
    why: "default text of an interval, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.excluded",
    motive: "pure",
    why: "default text for rows left out, replaceable as every label",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "rowAt",
    motive: "pure",
    why: "one invented row",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "tableOf",
    motive: "pure",
    why: "a whole JsonTable of some rows",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "show",
    motive: "framework",
    why: "renders into the lab page at once",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "hasSeriesPixels",
    motive: "framework",
    why: "reads the canvas of the page",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "drawBig",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "runLive",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "showLabels",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "showSample",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/e2e/charts.limits.spec.ts",
    name: "recordDrawing",
    motive: "framework",
    why: "Playwright init script that records canvas calls",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "tableOf",
    motive: "pure",
    why: "a closed JsonTable of some rows",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "plot",
    motive: "framework",
    why: "the focusable plot of the rendered chart",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "press",
    motive: "framework",
    why: "fires a key on the plot with Testing Library",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "announced",
    motive: "framework",
    why: "the text of the live region",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "detail",
    motive: "framework",
    why: "the detail box, if shown",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "latest",
    motive: "framework",
    why: "the last drawing the engine double recorded",
  },
  {
    file: "tests/unit/charts/Charts.test.tsx",
    name: "boxes",
    motive: "pure",
    why: "the bars of the last drawing",
  },
  {
    file: "tests/unit/charts/histogram-bins.test.ts",
    name: "tableOf",
    motive: "pure",
    why: "an open JsonTable of one column",
  },
  {
    file: "tests/unit/charts/histogram-bins.test.ts",
    name: "countsOf",
    motive: "pure",
    why: "the counts of some bins",
  },
  {
    file: "tests/unit/charts/histogram-bins.test.ts",
    name: "edgesOf",
    motive: "pure",
    why: "the edges of some bins",
  },
  {
    file: "tests/unit/charts/scatter-model.test.ts",
    name: "PIXELS.x",
    motive: "framework",
    why: "the engine scales a model takes, as identity",
  },
  {
    file: "tests/unit/charts/scatter-model.test.ts",
    name: "PIXELS.y",
    motive: "framework",
    why: "the engine scales a model takes, as identity",
  },
  {
    file: "tests/unit/charts/scatter-model.test.ts",
    name: "PIXELS.xValueAt",
    motive: "framework",
    why: "the engine scales a model takes, as identity",
  },
  {
    file: "tests/unit/charts/scatter-model.test.ts",
    name: "rowsOf",
    motive: "pure",
    why: "scatter rows read from a table of some rows",
  },
  {
    file: "tests/unit/charts/scatter-model.test.ts",
    name: "modelOf",
    motive: "pure",
    why: "a model over some scatter rows",
  },
  {
    file: "tests/unit/charts/chart-keys.test.ts",
    name: "at",
    motive: "pure",
    why: "a place from a position and a series",
  },
  {
    file: "tests/unit/charts/point-reduction.test.ts",
    name: "pointsOf",
    motive: "pure",
    why: "points from a list of values",
  },
  {
    file: "tests/unit/charts/point-reduction.test.ts",
    name: "rowsOf",
    motive: "pure",
    why: "the rows of some points",
  },
  {
    file: "tests/unit/charts/series-data.test.ts",
    name: "tableOf",
    motive: "pure",
    why: "an open JsonTable holding some rows",
  },
  {
    file: "tests/unit/charts/series-palette.test.ts",
    name: "series",
    motive: "pure",
    why: "series named after their columns",
  },
  {
    file: "tests/unit/charts/series-palette.test.ts",
    name: "paints",
    motive: "pure",
    why: "the colours a palette hands out",
  },
  {
    file: "playground/GridDemo.tsx",
    name: "syntheticBatch",
    motive: "pure",
    why: "a deterministic demo batch by index",
  },
  {
    file: "playground/vite.config.ts",
    name: "themeBootstrap",
    motive: "framework",
    why: "the Vite plugin that inlines the theme bootstrap script",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.rangeOf",
    motive: "pure",
    why: "default text of a range, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.withRange",
    motive: "pure",
    why: "default wording of a range point's announcement, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.invertedRows",
    motive: "pure",
    why: "default text under a range chart with inverted rows, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.rangeInverted",
    motive: "pure",
    why: "default text of a range problem, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.announceTotal",
    motive: "pure",
    why: "default wording of the total after an announcement, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.announceSpan",
    motive: "pure",
    why: "default wording of a span being extended with the keys, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.formatShare",
    motive: "pure",
    why: "the default format of a share, a label the consumer replaces",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.withShare",
    motive: "pure",
    why: "default text of a value with its share, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.shareColumn",
    motive: "pure",
    why: "default name of a share column, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.negativeInStack",
    motive: "pure",
    why: "default text of a stacked bar refusal, replaceable as every label",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "tableOf",
    motive: "pure",
    why: "a closed JsonTable of the given rows",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "chart",
    motive: "pure",
    why: "the element under test with the given props",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "plot",
    motive: "pure",
    why: "the focusable plot",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "press",
    motive: "pure",
    why: "a key on the plot",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "announced",
    motive: "pure",
    why: "the announcement's text",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "detail",
    motive: "pure",
    why: "the detail box, if open",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "latest",
    motive: "pure",
    why: "the last drawing",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "boxes",
    motive: "pure",
    why: "the bars of the last drawing",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "marker",
    motive: "pure",
    why: "a mark over the drawing",
  },
  {
    file: "tests/unit/charts/BarLayouts.test.tsx",
    name: "spans",
    motive: "pure",
    why: "where each segment starts and ends",
  },
  {
    file: "tests/unit/charts/Figure.test.tsx",
    name: "figure",
    motive: "pure",
    why: "the figure under test",
  },
  {
    file: "tests/unit/charts/Figure.test.tsx",
    name: "trend",
    motive: "pure",
    why: "its small line, if any",
  },
  {
    file: "tests/unit/charts/Figure.test.tsx",
    name: "lines",
    motive: "pure",
    why: "the path of its line",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "tableOf",
    motive: "pure",
    why: "a closed JsonTable of the given rows",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "chart",
    motive: "pure",
    why: "the element under test with the given props",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "plot",
    motive: "pure",
    why: "the focusable plot",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "press",
    motive: "pure",
    why: "a key on the plot",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "announced",
    motive: "pure",
    why: "the announcement's text",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "detail",
    motive: "pure",
    why: "the detail box, if open",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "latest",
    motive: "pure",
    why: "the last drawing",
  },
  {
    file: "tests/unit/charts/RangeChart.test.tsx",
    name: "band",
    motive: "pure",
    why: "the band of the last drawing",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "showMoreLabels",
    motive: "composition",
    why: "mounts the lab page's later kinds",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "showMore",
    motive: "composition",
    why: "mounts one later kind for looking at",
  },
  {
    file: "tests/e2e/charts.limits.spec.ts",
    name: "labelFaults",
    motive: "composition",
    why: "reads the recorded labels of a page",
  },
  {
    file: "tests/unit/charts/detail-anchor.test.ts",
    name: "scales",
    motive: "pure",
    why: "plot scales whose values are pixels",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.totalTooLarge",
    motive: "pure",
    why: "default text of a stacked bar refusal, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.leftOutOfGrid",
    motive: "pure",
    why: "default text of a heatmap, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.repeatedCell",
    motive: "pure",
    why: "default text of a heatmap, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.tooManyCells",
    motive: "pure",
    why: "default text of a heatmap, replaceable as every label",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "gridRows",
    motive: "pure",
    why: "invented rows of a square grid",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "gridTable",
    motive: "pure",
    why: "a whole JsonTable of grid rows",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "showHeatmap",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "drawGrid",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "tableOf",
    motive: "pure",
    why: "a closed JsonTable of some rows",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "chart",
    motive: "pure",
    why: "the element under test with the given props",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "plot",
    motive: "framework",
    why: "the focusable plot",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "press",
    motive: "framework",
    why: "keys on the plot",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "announced",
    motive: "framework",
    why: "the announcement text",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "detail",
    motive: "framework",
    why: "the detail box, if shown",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "latest",
    motive: "pure",
    why: "what was drawn last",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "layers",
    motive: "pure",
    why: "the tiles of the last drawing",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "cells",
    motive: "pure",
    why: "the column and row of each tile",
  },
  {
    file: "tests/unit/charts/Heatmap.test.tsx",
    name: "scale",
    motive: "framework",
    why: "the texts of the scale",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.formatDuration",
    motive: "pure",
    why: "default text of a timeline, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.spanOf",
    motive: "pure",
    why: "default text of a timeline, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.endsBeforeStart",
    motive: "pure",
    why: "default text of a timeline, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.endBeforeStartRows",
    motive: "pure",
    why: "default text of a timeline, replaceable as every label",
  },
  {
    file: "src/charts/labels.ts",
    name: "DEFAULT_CHART_LABELS.timelineLeftOut",
    motive: "pure",
    why: "default text of a timeline, replaceable as every label",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "instant",
    motive: "pure",
    why: "a minute after the start, as ISO text",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "row",
    motive: "pure",
    why: "one run",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "tableOf",
    motive: "pure",
    why: "a closed JsonTable of some rows",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "chart",
    motive: "pure",
    why: "the element under test with the given props",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "plot",
    motive: "framework",
    why: "the focusable plot",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "press",
    motive: "framework",
    why: "keys on the plot",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "announced",
    motive: "framework",
    why: "the announcement text",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "detail",
    motive: "framework",
    why: "the detail box text",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "latest",
    motive: "pure",
    why: "what was drawn last",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "layers",
    motive: "pure",
    why: "the tiles of the last drawing",
  },
  {
    file: "tests/unit/charts/StateTimeline.test.tsx",
    name: "spansOf",
    motive: "pure",
    why: "each tile as minutes and height",
  },
  {
    file: "tests/unit/charts/shape-painter.test.ts",
    name: "painter",
    motive: "pure",
    why: "a painter whose axes are pixels",
  },
  {
    file: "tests/e2e/chart-lab/main.tsx",
    name: "showTimeline",
    motive: "framework",
    why: "entry point of the lab page",
  },
  {
    file: "tests/unit/ui/AccessDenied.test.tsx",
    name: "forbidden",
    motive: "pure",
    why: "a 403 with what the test gives it",
  },
  {
    file: "tests/unit/ui/AccountMenu.test.tsx",
    name: "trigger",
    motive: "framework",
    why: "the menu's button on the screen",
  },
  {
    file: "tests/unit/ui/AccountMenu.test.tsx",
    name: "panel",
    motive: "framework",
    why: "what the menu's button controls",
  },
  {
    file: "tests/unit/ui/AccountMenu.test.tsx",
    name: "isOpen",
    motive: "framework",
    why: "reads the button on the screen",
  },
  {
    file: "tests/unit/ui/AccountMenu.test.tsx",
    name: "open",
    motive: "composition",
    why: "draws the menu beside another control and opens it",
  },
  {
    file: "tests/unit/ui/SessionExpiryDialog.test.tsx",
    name: "draw",
    motive: "composition",
    why: "draws the dialog with fresh spies",
  },
  {
    file: "tests/unit/ui/SessionExpiryDialog.test.tsx",
    name: "button",
    motive: "framework",
    why: "a button of the screen by its name",
  },
  {
    file: "tests/unit/ui/SessionExpiryDialog.test.tsx",
    name: "escape",
    motive: "framework",
    why: "presses Escape where the focus is",
  },
  {
    file: "tests/unit/ui/SessionExpiryDialog.test.tsx",
    name: "timeLeft",
    motive: "framework",
    why: "the visible time on the screen",
  },
  {
    file: "tests/unit/ui/SessionExpiryDialog.test.tsx",
    name: "announcement",
    motive: "framework",
    why: "what the live region says",
  },
  {
    file: "tests/unit/ui/SignInError.test.tsx",
    name: "refusal",
    motive: "pure",
    why: "the failure a server answer makes",
  },
  {
    file: "tests/unit/ui/SignInError.test.tsx",
    name: "announced",
    motive: "framework",
    why: "the text of the alert regions",
  },
  {
    file: "tests/e2e/session-pieces.spec.ts",
    name: "header",
    motive: "framework",
    why: "the lab page's banner",
  },
  {
    file: "tests/e2e/session-pieces.spec.ts",
    name: "account",
    motive: "framework",
    why: "the header's account button",
  },
  {
    file: "tests/e2e/session-pieces.spec.ts",
    name: "warning",
    motive: "framework",
    why: "the expiry dialog of the page",
  },
  {
    file: "tests/e2e/session-pieces.spec.ts",
    name: "sticksOut",
    motive: "framework",
    why: "reads the page for what overflows its sides",
  },
  {
    file: "tests/e2e/session-notice.spec.ts",
    name: "warning",
    motive: "framework",
    why: "the expiry dialog of a page",
  },
  {
    file: "src/ui/form-labels.ts",
    name: "DEFAULT_FILE_FIELD_LABELS.tooLarge",
    motive: "pure",
    why: "default English text the consumer replaces: why a heavy file is refused",
  },
  {
    file: "src/ui/form-labels.ts",
    name: "DEFAULT_FILE_FIELD_LABELS.wrongType",
    motive: "pure",
    why: "default English text the consumer replaces: why a file of another type is refused",
  },
  {
    file: "src/ui/filter-tags-labels.ts",
    name: "DEFAULT_FILTER_TAGS_LABELS.remove",
    motive: "pure",
    why: "default English text the consumer replaces: the name of the control that removes a tag",
  },
  {
    file: "src/ui/pagination-labels.ts",
    name: "DEFAULT_PAGINATION_LABELS.range",
    motive: "pure",
    why: "default English text the consumer replaces: which rows are shown",
  },
  {
    file: "src/ui/bulk-actions-labels.ts",
    name: "DEFAULT_BULK_ACTIONS_LABELS.count",
    motive: "pure",
    why: "the sentence of a count of selected rows",
  },
  {
    file: "tests/unit/ui/DataTable.test.tsx",
    name: "keyOf",
    motive: "pure",
    why: "the key of a test row",
  },
  {
    file: "tests/unit/ui/DataTable.test.tsx",
    name: "rowOf",
    motive: "pure",
    why: "finds a row by the text it starts with",
  },
  {
    file: "tests/unit/ui/DataTable.test.tsx",
    name: "tabStops",
    motive: "pure",
    why: "the rows the Tab key stops at",
  },
  {
    file: "tests/unit/ui/DataTable.test.tsx",
    name: "press",
    motive: "framework",
    why: "presses a key on a row: a step of the test runner's",
  },
  {
    file: "tests/unit/ui/FacetList.test.tsx",
    name: "hrefOf",
    motive: "pure",
    why: "the address of a test option",
  },
  {
    file: "tests/unit/ui/FilterTags.test.tsx",
    name: "remover",
    motive: "pure",
    why: "finds the control that removes a tag",
  },
  {
    file: "tests/unit/ui/FilterTags.test.tsx",
    name: "remove",
    motive: "framework",
    why: "removes a tag as a person does: a step of the test runner's",
  },
  {
    file: "tests/unit/ui/Pagination.test.tsx",
    name: "hrefOfPage",
    motive: "pure",
    why: "the address of a test page",
  },
  {
    file: "tests/unit/ui/Pagination.test.tsx",
    name: "numbered",
    motive: "pure",
    why: "builds the pagination element a test draws",
  },
  {
    file: "tests/unit/ui/Pagination.test.tsx",
    name: "link",
    motive: "pure",
    why: "finds a link by its name",
  },
  {
    file: "tests/unit/ui/Pagination.test.tsx",
    name: "hrefOfCursor",
    motive: "pure",
    why: "the address of a test cursor",
  },
  {
    file: "tests/e2e/listing.spec.ts",
    name: "lamps",
    motive: "pure",
    why: "the listing's main table on a page",
  },
  {
    file: "tests/e2e/listing.spec.ts",
    name: "dataRows",
    motive: "pure",
    why: "the rows of data of a table",
  },
  {
    file: "tests/e2e/listing.spec.ts",
    name: "requests",
    motive: "pure",
    why: "how many requests the page has marked",
  },
  {
    file: "tests/e2e/listing.spec.ts",
    name: "open",
    motive: "framework",
    why: "opens the lab and waits for both tables: a step of the test runner's",
  },
  {
    file: "tests/unit/ui/DataTable.test.tsx",
    name: "focusOn",
    motive: "framework",
    why: "focuses a row inside act: a step of the test runner's",
  },
  {
    file: "src/ui/popover-position.ts",
    name: "popoverPositionOf",
    motive: "pure",
    why: "where a panel goes, from three rectangles' numbers",
  },
  {
    file: "src/ui/menu-keys.ts",
    name: "menuIndexAfter",
    motive: "pure",
    why: "which index a key moves to, over a key, an index and labels",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "button",
    motive: "framework",
    why: "the button on the screen",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "announced",
    motive: "framework",
    why: "reads the live region on the screen",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "press",
    motive: "framework",
    why: "a click inside act",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "wait",
    motive: "framework",
    why: "advances the fake clock inside act",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "settle",
    motive: "framework",
    why: "ends a held copy inside act",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "succeed",
    motive: "framework",
    why: "a copy callback that works",
  },
  {
    file: "tests/unit/ui/CopyButton.test.tsx",
    name: "heldCopy",
    motive: "composition",
    why: "a copy spy with the calls it holds",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "trigger",
    motive: "framework",
    why: "the menu's button on the screen",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "isOpen",
    motive: "framework",
    why: "reads the button on the screen",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "item",
    motive: "framework",
    why: "a menu item by its name",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "focused",
    motive: "framework",
    why: "reads what has the focus",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "press",
    motive: "framework",
    why: "a key on what has the focus",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "show",
    motive: "composition",
    why: "draws the menu beside another control",
  },
  {
    file: "tests/unit/ui/MenuButton.test.tsx",
    name: "open",
    motive: "composition",
    why: "draws the menu and opens it",
  },
  {
    file: "tests/unit/ui/Popover.test.tsx",
    name: "trigger",
    motive: "framework",
    why: "the panel's button on the screen",
  },
  {
    file: "tests/unit/ui/Popover.test.tsx",
    name: "panel",
    motive: "framework",
    why: "what the button controls",
  },
  {
    file: "tests/unit/ui/Popover.test.tsx",
    name: "isOpen",
    motive: "framework",
    why: "reads the button on the screen",
  },
  {
    file: "tests/unit/ui/Popover.test.tsx",
    name: "show",
    motive: "composition",
    why: "draws the panel beside another control",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "control",
    motive: "framework",
    why: "the described control on the screen",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "tip",
    motive: "framework",
    why: "the tip on the screen",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "isShown",
    motive: "framework",
    why: "asks the popover double about the tip",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "wait",
    motive: "framework",
    why: "advances the fake clock inside act",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "hover",
    motive: "framework",
    why: "a pointer coming over the control",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "leave",
    motive: "framework",
    why: "a mouse leaving the control",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "show",
    motive: "composition",
    why: "draws a control with its tip",
  },
  {
    file: "tests/unit/ui/Tooltip.test.tsx",
    name: "focusAs",
    motive: "framework",
    why: "focuses with or without the ring jsdom cannot tell",
  },
  {
    file: "tests/unit/ui/popover-position.test.ts",
    name: "buttonAt",
    motive: "pure",
    why: "a button's edges from its corner",
  },
  {
    file: "tests/e2e/popovers.spec.ts",
    name: "button",
    motive: "framework",
    why: "a button of the lab by its exact name",
  },
  {
    file: "tests/e2e/popovers.spec.ts",
    name: "expectInTheWindow",
    motive: "framework",
    why: "an assertion on what the browser drew",
  },
];

export const FRAMEWORK_ROLES = ["component", "hook"] as const;
export type FrameworkRole = (typeof FRAMEWORK_ROLES)[number];

export interface ModuleFunction {
  readonly file: string;
  readonly name: string;
  /** Set only when the function plays the role: a component returns JSX, a hook calls a hook. */
  readonly role?: FrameworkRole;
}

/** The scanned trees: the library, its tests and the playground. */
const SCANNED_ROOTS = ["src", "tests", "playground"] as const;
/** Where a component or a hook may live without an entry: React's own layers, test fixtures and the playground. */
const FRAMEWORK_SCOPES = [
  "src/react/",
  "src/ui/",
  "src/grid/",
  "src/charts/",
  "src/query/",
  "tests/",
  "playground/",
] as const;
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;
const HOOK_NAME = /^use[A-Z][A-Za-z0-9]*$/;
const HOOK_CALL = /^use([A-Z]|$)/;
const SOURCE_FILE = /\.tsx?$/;

export type FunctionNode = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | ts.MethodDeclaration;

/** Reads every module-level function with the TypeScript parser, and what framework role each one plays. */
export class ModuleFunctionScanner {
  constructor(private readonly root: string) {}

  /** Every module-level function under `src/`, `tests/` and `playground/`. */
  scan(): ModuleFunction[] {
    return SCANNED_ROOTS.flatMap((tree) =>
      new SourceTree(join(this.root, tree)).files((name) => this.isSourceFile(name)),
    ).flatMap((path) => this.functionsIn(this.repositoryPath(path), readFileSync(path, "utf8")));
  }

  /**
   * Module-level function declarations, `const name = () => …` / `function` expressions, functions held by a
   * module-level object literal (also under `as const`, `satisfies`, parentheses, or nested), and an anonymous
   * default export, in one file.
   */
  functionsIn(file: string, text: string): ModuleFunction[] {
    return this.declarationsIn(file, text).map(([name, node]) => this.moduleFunction(file, name, node));
  }

  /** The same functions with their syntax nodes. */
  declarationsIn(file: string, text: string): Array<[string, FunctionNode]> {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    return source.statements.flatMap((statement) => this.functionsOf(statement));
  }

  private moduleFunction(file: string, name: string, node: FunctionNode): ModuleFunction {
    const role = this.roleOf(name, node);
    return role ? { file, name, role } : { file, name };
  }

  private roleOf(name: string, node: FunctionNode): FrameworkRole | undefined {
    if (COMPONENT_NAME.test(name) && this.contains(node, (child) => this.isJsx(child))) return "component";
    if (HOOK_NAME.test(name) && this.contains(node, (child) => this.isHookCall(child))) return "hook";
    return undefined;
  }

  private functionsOf(statement: ts.Statement): Array<[string, FunctionNode]> {
    if (ts.isFunctionDeclaration(statement)) return [[statement.name?.text ?? "default", statement]];
    if (ts.isExportAssignment(statement)) {
      const expression = this.unwrapped(statement.expression);
      return this.isFunction(expression) ? [["default", expression]] : [];
    }
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations.flatMap((declaration) =>
      declaration.initializer ? this.functionsInValue(declaration.name.getText(), declaration.initializer) : [],
    );
  }

  /** A function value, or the functions an object literal holds, named `object.key` (`object.inner.key` nested). */
  private functionsInValue(name: string, value: ts.Expression): Array<[string, FunctionNode]> {
    const expression = this.unwrapped(value);
    if (this.isFunction(expression)) return [[name, expression]];
    if (!ts.isObjectLiteralExpression(expression)) return [];
    return expression.properties.flatMap((property): Array<[string, FunctionNode]> => {
      if (!property.name) return [];
      const key = `${name}.${property.name.getText()}`;
      if (ts.isMethodDeclaration(property)) return [[key, property]];
      return ts.isPropertyAssignment(property) ? this.functionsInValue(key, property.initializer) : [];
    });
  }

  /** The expression under `as`, `satisfies` and parentheses, which do not change what it is. */
  private unwrapped(expression: ts.Expression): ts.Expression {
    if (
      ts.isAsExpression(expression) ||
      ts.isSatisfiesExpression(expression) ||
      ts.isParenthesizedExpression(expression)
    ) {
      return this.unwrapped(expression.expression);
    }
    return expression;
  }

  private isFunction(node: ts.Expression): node is ts.ArrowFunction | ts.FunctionExpression {
    return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
  }

  private isJsx(node: ts.Node): boolean {
    return ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node);
  }

  private isHookCall(node: ts.Node): boolean {
    if (!ts.isCallExpression(node)) return false;
    const callee = node.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : "";
    return HOOK_CALL.test(name);
  }

  private contains(node: ts.Node, matches: (child: ts.Node) => boolean): boolean {
    return matches(node) || (ts.forEachChild(node, (child) => this.contains(child, matches) || undefined) ?? false);
  }

  private isSourceFile(name: string): boolean {
    return SOURCE_FILE.test(name) && !name.endsWith(".d.ts");
  }

  private repositoryPath(path: string): string {
    return relative(this.root, path).split(sep).join("/");
  }
}

/** Decides which module-level functions break constitution III. */
export class LooseFunctionRule {
  constructor(private readonly allowed: readonly AllowedLooseFunction[]) {}

  /** The functions that neither play a framework role in a framework scope nor are registered with a motive. */
  violationsIn(functions: readonly ModuleFunction[]): ModuleFunction[] {
    return functions.filter((found) => !this.isFrameworkFunction(found) && !this.isRegistered(found));
  }

  /** Registered entries whose function no longer exists, so the list cannot rot. */
  staleEntriesFor(functions: readonly ModuleFunction[]): AllowedLooseFunction[] {
    return this.allowed.filter(
      (entry) => !functions.some((found) => found.file === entry.file && found.name === entry.name),
    );
  }

  private isFrameworkFunction(found: ModuleFunction): boolean {
    return found.role !== undefined && FRAMEWORK_SCOPES.some((scope) => found.file.startsWith(scope));
  }

  private isRegistered(found: ModuleFunction): boolean {
    return this.allowed.some((entry) => entry.file === found.file && entry.name === found.name);
  }
}
