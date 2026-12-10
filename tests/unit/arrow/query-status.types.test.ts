import { describe, expectTypeOf, it } from "vitest";
import type { ArrowQueryController, QueryExecution, QueryStatus } from "../../../src/arrow";

/** A product's status, wider than the library's: what periplo's transport could return. */
interface ProductStatus extends QueryStatus {
  readonly snapshots: Readonly<Record<string, number>>;
}

describe("the minimal query status (FR-003, research R5)", () => {
  it("has exactly the state, the rows, whether it was truncated and the error", () => {
    expectTypeOf<keyof QueryStatus>().toEqualTypeOf<"state" | "rows" | "isTruncated" | "error">();
    expectTypeOf<keyof Extract<QueryExecution, { kind: "completed" }>>().toEqualTypeOf<
      "kind" | "generation" | "queryId" | "status"
    >();
  });

  it("keeps a product's wider status, typed, in the completed state", () => {
    type Completed = Extract<QueryExecution<ProductStatus>, { kind: "completed" }>;
    expectTypeOf<Completed["status"]["snapshots"]>().toEqualTypeOf<Readonly<Record<string, number>>>();
    expectTypeOf<ReturnType<ArrowQueryController<ProductStatus>["getState"]>>().toEqualTypeOf<
      QueryExecution<ProductStatus>
    >();
    expectTypeOf<QueryExecution<ProductStatus>>().toExtend<QueryExecution>();
  });

  it("lets a product widen it, but not redefine a field the library owns", () => {
    expectTypeOf<ProductStatus>().toExtend<QueryStatus>();
    // @ts-expect-error: rows belongs to the library and stays a number.
    expectTypeOf<{ readonly rows: string } & Omit<QueryStatus, "rows">>().toExtend<QueryStatus>();
  });
});
