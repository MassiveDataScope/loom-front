# Requests and failures

Use this to limit how long a request may wait, to contain a screen that fails and to answer a refusal with an error body the library reads. Import `LoomClient` from `@massivedatascope/loom-front/http`, `ApiError` from `@massivedatascope/loom-front/core` and `ErrorBoundary` from `@massivedatascope/loom-front/ui`.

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

## The error body of the server

`LoomClient` turns every refusal into an `ApiError`, reading `{"detail": {…}}` with `ApiError.fromLoomBody`. It never
throws: what it cannot read is ignored.

<!-- readme-error-body-example:start -->

```ts
import { ApiError } from "@massivedatascope/loom-front/core";

export const refusal = ApiError.fromLoomBody(422, {
  detail: {
    code: "validation_failed",
    message: "The part was not saved",
    trace_id: "4bf92f3577b34da6",
    entity: "part",
    id: 7,
    violations: [{ field: "name", message: "Too long" }, { field: "stock" }],
    committed: false,
    query_id: "q-1",
  },
});
```

<!-- readme-error-body-example:end -->

| Key of `detail` | `ApiError`    | Read when                               | Otherwise                        |
| --------------- | ------------- | --------------------------------------- | -------------------------------- |
| `code`          | `code`        | a non-empty string                      | `http_<status>`                  |
| `message`       | `message`     | a non-empty string                      | `Request failed with status <n>` |
| `trace_id`      | `traceId`     | a non-empty string                      | absent                           |
| `entity`        | `entity`      | a non-empty string                      | absent                           |
| `id`            | `entityId`    | a string or a number                    | absent                           |
| `violations`    | `violations`  | a list                                  | empty                            |
| `reason`        | `reason`      | a non-empty string                      | absent                           |
| `missing`       | `missing`     | a list with at least one non-empty text | absent                           |
| `committed`     | `isCommitted` | a boolean                               | absent: the server did not say   |
| `retryable`     | `isRetryable` | a boolean                               | true for 429 and 503 only        |

- A violation is `{ "field": "…", "message": "…" }`. An entry without a non-empty `field` and `message` is dropped, as
  is any other key of an entry. In `missing`, what is not a non-empty string is dropped.
- A `detail` that is a string is the `message`. Any other `detail` that is not an object, a body without one and a body
  that is not JSON give `http_<status>` and `Request failed with status <n>`: a list of validation errors in `detail`
  is not read.
- Every other key of `detail`, `retryable` among them, is kept unchecked in `fields`, except `__proto__`,
  `constructor` and `prototype`. Keys outside `detail` are ignored.
- `http` reads no more than 64 KiB of a refusal's body. `retryAfterSeconds` comes from the `Retry-After` header, and
  the `challenge` of a 401 from `WWW-Authenticate` or a `detail.code` of `insufficient_authentication`.

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`ErrorBoundary`, `DEFAULT_ERROR_BOUNDARY_LABELS`:

<!-- DEFAULT_ERROR_BOUNDARY_LABELS:start -->

| Key         | Default                         |
| ----------- | ------------------------------- |
| `title`     | `Something went wrong`          |
| `message`   | `This part could not be shown.` |
| `retry`     | `Try again`                     |
| `reference` | `Reference for support`         |

<!-- DEFAULT_ERROR_BOUNDARY_LABELS:end -->
