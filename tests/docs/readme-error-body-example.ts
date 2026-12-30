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
