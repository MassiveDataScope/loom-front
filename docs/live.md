# Live data

Use this to show data that the server keeps sending. Import `EventChannel` from `@massivedatascope/loom-front/live` and `LiveTable` from `@massivedatascope/loom-front/data`.

See it in the playground: run `npm run playground` and open `#live`.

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
  [Security](security.md)): the browser's `EventSource` cannot send headers, and this never puts a token in the URL. Pass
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

## From a webhook to the screen

A browser cannot receive a webhook. The third party calls your server, and your server tells the page:

1. The third party posts the webhook to **your server**.
2. The server checks its signature over the raw body, before reading it, and refuses it when it does not match. The
   secret never reaches the browser.
3. The server drops the ones it already has, stores the event with an increasing `id` and answers at once.
4. The server sends it to the connected pages the person may see it on, as `id:`, `event:` and `data:`. To a page that
   comes back with `Last-Event-ID`, it first sends what came after that id.
