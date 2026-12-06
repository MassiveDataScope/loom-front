import { tableFromArrays, type RecordBatch, type Schema } from "apache-arrow";
import { describe, expect, it } from "vitest";
import type { ArrowQueryTransport, QueryStatus } from "../arrow/index.js";
import type { TransportScenario } from "./arrow-doubles.js";

/** Builds a transport that serves `scenario`: a double plays it; a product's transport answers it from a fake server. */
export type ArrowTransportFactory = (scenario: TransportScenario) => ArrowQueryTransport;

/** Each case fails rather than hangs: a transport that never answers breaks the contract. */
const CASE_TIMEOUT_MS = 2_000;

/**
 * What every `ArrowQueryTransport` promises (its TSDoc, and what `ArrowQueryController` relies on), for the double and
 * for a product's transport alike. It compares values, never identities: a real transport decodes new objects.
 */
export function describeArrowQueryTransportContract(name: string, makeTransport: ArrowTransportFactory): void {
  describe(`${name} honours the ArrowQueryTransport contract`, () => {
    const table = tableFromArrays({ id: Int32Array.of(1, 2, 3) });
    const status: QueryStatus = { state: "completed", rows: 3, isTruncated: false };
    const scenario: TransportScenario = {
      schema: table.schema,
      batches: [...table.slice(0, 2).batches, ...table.slice(2).batches],
      status,
    };
    const columnsOf = (schema: Schema) => schema.fields.map((field) => [field.name, String(field.type)]);
    const cellsOf = (batches: readonly RecordBatch[]) =>
      batches.map((batch) => Array.from(batch.getChildAt(0)?.toArray() ?? [], Number));
    const drain = async (batches: AsyncIterable<RecordBatch>) => {
      const delivered: RecordBatch[] = [];
      for await (const batch of batches) delivered.push(batch);
      return delivered;
    };

    it("resolves start with the result's schema", async () => {
      const started = await makeTransport(scenario).start("select id", { signal: new AbortController().signal });
      expect(columnsOf(started.schema)).toEqual(columnsOf(scenario.schema));
    }, CASE_TIMEOUT_MS);

    it("delivers every batch in order, then ends", async () => {
      const started = await makeTransport(scenario).start("select id", { signal: new AbortController().signal });
      expect(cellsOf(await drain(started.batches))).toEqual(cellsOf(scenario.batches));
    }, CASE_TIMEOUT_MS);

    it("rejects start with an AbortError when the signal has already aborted", async () => {
      const abort = new AbortController();
      abort.abort();
      await expect(makeTransport(scenario).start("select id", { signal: abort.signal })).rejects.toMatchObject({
        name: "AbortError",
      });
    }, CASE_TIMEOUT_MS);

    it("rejects the batches when the signal aborts during the stream", async () => {
      const abort = new AbortController();
      const started = await makeTransport(scenario).start("select id", { signal: abort.signal });
      abort.abort();
      await expect(drain(started.batches)).rejects.toBeDefined();
    }, CASE_TIMEOUT_MS);

    it("rejects the batches when the stream breaks", async () => {
      const broken = makeTransport({ ...scenario, failAfter: 1 });
      const started = await broken.start("select id", { signal: new AbortController().signal });
      await expect(drain(started.batches)).rejects.toBeDefined();
    }, CASE_TIMEOUT_MS);

    it("answers the server's status of the query it started", async () => {
      const transport = makeTransport(scenario);
      const signal = new AbortController().signal;
      const { queryId } = await transport.start("select id", { signal });
      expect(queryId).toEqual(expect.any(String));
      await expect(transport.status(queryId ?? "", { signal })).resolves.toMatchObject(status);
    }, CASE_TIMEOUT_MS);

    it("settles cancel, even if by rejecting", async () => {
      const transport = makeTransport(scenario);
      const { queryId } = await transport.start("select id", { signal: new AbortController().signal });
      const [outcome] = await Promise.allSettled([transport.cancel(queryId ?? "")]);
      expect(["fulfilled", "rejected"]).toContain(outcome?.status);
    }, CASE_TIMEOUT_MS);
  });
}
