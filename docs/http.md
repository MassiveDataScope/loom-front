# Requests and failures

Use this to limit how long a request may wait and to contain a screen that fails. Import `LoomClient` from `@massivedatascope/loom-front/http` and `ErrorBoundary` from `@massivedatascope/loom-front/ui`.

See it in the playground: run `npm run playground` and open `#errors`.

## A time limit for requests

`new LoomClient<paths>({ baseUrl: "/api/v1", timeoutMs: 10_000 })` gives each send that long to receive the
answer's headers. Without `timeoutMs` there is no limit.

- A `GET` or `HEAD` that runs out fails with `timeout`, which may be retried. A command ends as `unconfirmed`: the
  server may have applied it, and the library never sends it again.
- A successful body is never cut, so an Arrow stream may last longer. The body of a refusal is read within the same
  time; if it runs out, the `ApiError` still has the status the server answered.
- A slow query answers its headers late: give it a client with a longer limit, or with none.

## A screen that fails

```tsx
<ErrorBoundary resetKey={path} onError={(error, { traceId }) => report(error, traceId)}>
  <Screen />
</ErrorBoundary>
```

`ErrorBoundary`, from `ui`, shows in place of its children that something failed, with a retry and the trace id
when there is one, never the error's message or stack. A change of `resetKey` shows the children again. `labels`
translates its words and `fallback` replaces it. Like any React error boundary, it does not see failures of event
handlers or of asynchronous work.
