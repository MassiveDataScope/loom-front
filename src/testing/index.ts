/**
 * Test doubles and contract batteries for the ports a consumer implements: run a battery against your own
 * adapter to prove it keeps the same contract as the library's. Only tests load this entry; no production entry
 * imports it, so an application that does not import it never ships it. Needs `vitest` (an optional peer).
 *
 * @packageDocumentation
 */
export { MemoryCsrfTokenSource } from "./credential-doubles.js";
export { MemoryPreferenceStore } from "./preference-doubles.js";
export {
  ScriptedArrowQueryTransport,
  type ScriptedBatchStream,
  type ScriptedTransportOptions,
  type TransportScenario,
} from "./arrow-doubles.js";
export { describeCsrfTokenSourceContract, type CsrfSourceFactory } from "./csrf-token-source.contract.js";
export { describePreferenceStoreContract } from "./preference-store.contract.js";
export { describeArrowQueryTransportContract, type ArrowTransportFactory } from "./arrow-query-transport.contract.js";
