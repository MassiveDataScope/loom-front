import { tableFromArrays, type RecordBatch, type Schema } from "apache-arrow";
import { describe, expect, it } from "vitest";
import type { ArrowQueryTransport, QueryStatus, StartedQuery } from "../../arrow/index.js";
import type { ExpectedRequest, TransportScenario } from "../arrow-doubles.js";

/**
 * Builds a transport that serves `scenario`: a double plays it; a product's transport answers it from a fake server
 * that serves only `scenario.request` and `scenario.queryId`, and refuses any other request or id.
 */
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
    const request: ExpectedRequest = { sql: "select id from numbers", maxRows: 1_000 };
    const status: QueryStatus = { state: "completed", rows: 3, isTruncated: false };
    const scenario: TransportScenario = {
      request,
      queryId: "contract-query",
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
    const startAsked = (transport: ArrowQueryTransport, signal = new AbortController().signal): Promise<StartedQuery> =>
      transport.start(request.sql, { signal, maxRows: request.maxRows });

    it(
      "resolves start with the result's schema",
      async () => {
        const abort = new AbortController();
        const started = await startAsked(makeTransport(scenario), abort.signal);
        expect(columnsOf(started.schema)).toEqual(columnsOf(scenario.schema));
        // A generator closed before its first read never runs its cleanup: the abort is what lets the stream go.
        abort.abort();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "delivers every batch in order, then ends",
      async () => {
        const started = await startAsked(makeTransport(scenario));
        expect(cellsOf(await drain(started.batches))).toEqual(cellsOf(scenario.batches));
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "rejects start with an AbortError when the signal has already aborted",
      async () => {
        const abort = new AbortController();
        abort.abort();
        await expect(startAsked(makeTransport(scenario), abort.signal)).rejects.toMatchObject({ name: "AbortError" });
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "rejects the batches when the signal aborts during the stream",
      async () => {
        const abort = new AbortController();
        const started = await startAsked(makeTransport(scenario), abort.signal);
        abort.abort();
        await expect(drain(started.batches)).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "rejects the batches when the stream breaks",
      async () => {
        const started = await startAsked(makeTransport({ ...scenario, failAfter: 1 }));
        await expect(drain(started.batches)).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "sends the SQL and the row limit it is given: another query or another limit is refused",
      async () => {
        const transport = makeTransport(scenario);
        const signal = new AbortController().signal;
        await expect(
          transport.start(`${request.sql} where id > 1`, { signal, maxRows: request.maxRows }),
        ).rejects.toBeDefined();
        await expect(
          transport.start(request.sql, { signal, maxRows: (request.maxRows ?? 0) + 1 }),
        ).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "answers, once the stream has ended, the server's status of the query it started, and of no other",
      async () => {
        const transport = makeTransport(scenario);
        const signal = new AbortController().signal;
        const started = await startAsked(transport, signal);
        expect(started.queryId).toBe(scenario.queryId);
        await drain(started.batches);
        await expect(transport.status(started.queryId ?? "", { signal })).resolves.toMatchObject(status);
        await expect(transport.status(`${started.queryId ?? ""}-other`, { signal })).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "rejects status when its signal has already aborted",
      async () => {
        const transport = makeTransport(scenario);
        const started = await startAsked(transport);
        await drain(started.batches);
        const abort = new AbortController();
        abort.abort();
        await expect(transport.status(started.queryId ?? "", { signal: abort.signal })).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "cancels the query it started, and rejects when the server refuses another id",
      async () => {
        const transport = makeTransport(scenario);
        const abort = new AbortController();
        const { queryId } = await startAsked(transport, abort.signal);
        abort.abort();
        await expect(transport.cancel(queryId ?? "")).resolves.toBeUndefined();
        await expect(transport.cancel(`${queryId ?? ""}-other`)).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );
  });
}
