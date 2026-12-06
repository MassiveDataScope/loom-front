import { describe, expectTypeOf, it } from "vitest";
import type { QueryExecution, QueryStatus } from "../../../src/arrow";

/** A product's status, wider than the library's: what periplo's transport could return. */
interface ProductStatus extends QueryStatus {
  readonly snapshots: Readonly<Record<string, number>>;
}

describe("the minimal query status (FR-003, research R5)", () => {
  it("has exactly the state, the rows, whether it was truncated and the error", () => {
    expectTypeOf<keyof QueryStatus>().toEqualTypeOf<"state" | "rows" | "isTruncated" | "error">();
    expectTypeOf<keyof Extract<QueryExecution, { kind: "completed" }>>().toEqualTypeOf<
      "kind" | "generation" | "queryId" | "rows" | "isTruncated"
    >();
  });

  it("lets a product widen it, but not redefine a field the library owns", () => {
    expectTypeOf<ProductStatus>().toExtend<QueryStatus>();
    // @ts-expect-error: rows belongs to the library and stays a number.
    expectTypeOf<{ readonly rows: string } & Omit<QueryStatus, "rows">>().toExtend<QueryStatus>();
  });
});
