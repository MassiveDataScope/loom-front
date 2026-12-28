/**
 * In-memory doubles for the ports a consumer implements, usable from any test runner or story. Their contract
 * batteries, which need `vitest`, live in the `testing/vitest` entry. No production entry imports this one.
 *
 * @packageDocumentation
 */
export { MemoryCsrfTokenSource, MemoryTokenSource } from "./credential-doubles.js";
export {
  MemoryEventStream,
  type MemoryEventStreamOptions,
  type MemoryStreamEvent,
  type MemoryStreamRequest,
} from "./event-stream-doubles.js";
export { MemorySystemNotifier, type MemorySystemNotifierOptions } from "./live-doubles.js";
export { MemoryPreferenceStore } from "./preference-doubles.js";
export { MemorySessionGateway, MemorySessionTabs, type MemorySessionGatewayOptions } from "./session-doubles.js";
export {
  ScriptedArrowQueryTransport,
  type ExpectedRequest,
  type ScriptedBatchStream,
  type ScriptedTransportOptions,
  type TransportScenario,
} from "./arrow-doubles.js";
export { MemoryPersonActivity, MemorySessionClock, type MemorySessionClockOptions } from "./session-time-doubles.js";
