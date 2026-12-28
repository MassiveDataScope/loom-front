/**
 * Contract batteries for the ports a consumer implements: run one against your own adapter, from a Vitest test, to
 * prove it keeps the same contract as the library's doubles. Needs `vitest` (an optional peer).
 *
 * @packageDocumentation
 */
export { describeCsrfTokenSourceContract, type CsrfSourceFactory } from "./csrf-token-source.contract.js";
export {
  describeEventStreamContract,
  type EventStreamFactory,
  type EventStreamHarness,
  type EventStreamScenario,
} from "./event-stream.contract.js";
export { describePreferenceStoreContract, type PreferenceStoreFactory } from "./preference-store.contract.js";
export {
  describeSystemNotifierContract,
  type SystemNotifierFactory,
  type SystemNotifierHarness,
  type SystemNotifierScenario,
} from "./system-notifier.contract.js";
export { describeTokenSourceContract, type TokenSourceFactory } from "./token-source.contract.js";
export {
  describeTabularSourceContract,
  type TabularSourceFactory,
  type TabularSourceHarness,
} from "./tabular-source.contract.js";
export { describeArrowQueryTransportContract, type ArrowTransportFactory } from "./arrow-query-transport.contract.js";
export {
  describeSessionGatewayContract,
  type SessionGatewayFactory,
  type SessionGatewayHarness,
  type SessionGatewayScenario,
} from "./session-gateway.contract.js";
export {
  describeSessionTabsContract,
  type SessionTabsFactory,
  type SessionTabsHarness,
} from "./session-tabs.contract.js";
export {
  describeSessionClockContract,
  type SessionClockFactory,
  type SessionClockHarness,
} from "./session-clock.contract.js";
export {
  describePersonActivityContract,
  type PersonActivityFactory,
  type PersonActivityHarness,
} from "./person-activity.contract.js";
