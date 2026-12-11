import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core";
import { BASE_URL, RecordingClient } from "./client-doubles";

const TRAVERSALS = fc.constantFrom(".", "..", "%2e", "%2E%2e", "/", "\\", "?", "#", "%2f", "..%2f");
const PATH_PARAMETER = fc.oneof(
  fc.string(),
  fc.string({ unit: "grapheme" }),
  fc.array(fc.oneof(TRAVERSALS, fc.string({ maxLength: 3 })), { maxLength: 6 }).map((parts) => parts.join("")),
);

/** README "What LoomClient guarantees": a path parameter can never turn the request into a different route. */
describe("LoomClient path parameter properties", () => {
  it("either refuses a parameter or sends it inside its own segment of the base path", async () => {
    await fc.assert(
      fc.asyncProperty(PATH_PARAMETER, async (id) => {
        const { client, sent } = new RecordingClient({}, () => new Response(null, { status: 204 }));
        const failure = await client.api.DELETE("/queries/{id}", { params: { path: { id } } }).then(
          () => undefined,
          (error: unknown) => error,
        );

        if (failure !== undefined) {
          expect(failure).toBeInstanceOf(ApiError);
          expect((failure as ApiError).code).toBe("invalid_path_parameter");
          expect(sent()).toEqual([]);
          return;
        }
        expect(sent()).toHaveLength(1);
        const url = new URL(sent()[0]?.url ?? "");
        expect({ origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash }).toEqual({
          origin: new URL(BASE_URL).origin,
          pathname: `/api/v1/queries/${encodeURIComponent(id)}`,
          search: "",
          hash: "",
        });
      }),
      { numRuns: 300 },
    );
  });
});
