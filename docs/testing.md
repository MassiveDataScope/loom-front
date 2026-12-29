# Testing your adapters

Use this to test your adapters and your screens without a network. Import the doubles from `@massivedatascope/loom-front/testing` and the contract suites from `@massivedatascope/loom-front/testing/vitest`.

The playground has no section for this.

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
