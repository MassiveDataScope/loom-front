# Where state lives in a product

Use this to decide where each piece of a product's state goes. There is nothing to import.

The playground has no section for this.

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
