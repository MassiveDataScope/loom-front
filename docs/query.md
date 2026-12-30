# Reading and sending

Use this to read from the server and to send commands. Import `QueryStore`, `QueryStoreProvider`, `QueryView`, `useRead` and `useCommand` from `@massivedatascope/loom-front/query`.

See it in the playground: run `npm run playground` and open `#queries`.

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
  it. It is cancelled once nobody waits, except one begun by a drawing that React abandons, which finishes and is kept.
  An answer stays fresh for 30 s; drawing again asks nothing.
- `new QueryStore({ session })` forgets everything when the session ends or another person takes over, asks nothing
  while it is closed, and reads what is mounted again on the next one. Renewing changes nothing.
- `store.refresh(...prefixes)` reads again what is shown and marks the rest. `put` paints a known answer, still to be
  read, and drops an older one on its way; `peek` gives the server's last one without asking.
- `useCommand({ send, refreshes })` sends once at a time and never retries. It refreshes after a success and after
  `unconfirmed`, since the server may have applied it.
- `QueryView` draws progress, the content, a not-found for a 404, or the `ApiError`; its words are `labels`. It offers
  a retry when there was no answer, on any 5xx and on an error that is retryable, as a 429 is unless it says otherwise. A command is never
  repeated by itself.

Nothing is retried, nor asked for on window focus or on reconnecting.

## Avoiding cascades of requests

A request starts when something that reads it is drawn. If a child is drawn only once its parent has its answer, the
child's request waits for the parent's.

- Call every `useRead` a screen needs in the screen itself, not only in the children that show them: they all go out
  together, and the children share them.
- A list and a detail are two keys: changing the open record does not read the list again. `put` the summary the list
  already has under the detail's key to paint it while the whole record arrives.
- Data made of several answers is one composed read, `load: async ({ load }) => Promise.all(ids.map((id) =>
load(part(id))))`: each part is asked for at most once, however many reads need it.
- Refreshing a part does not refresh what was composed from it: give `refreshes` both keys.

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`QueryView`, `DEFAULT_QUERY_LABELS`:

<!-- DEFAULT_QUERY_LABELS:start -->

| Key             | Default             |
| --------------- | ------------------- |
| `loading`       | `Loading`           |
| `retry`         | `Retry`             |
| `notFound`      | `Not found`         |
| `refreshFailed` | `Could not refresh` |

<!-- DEFAULT_QUERY_LABELS:end -->
