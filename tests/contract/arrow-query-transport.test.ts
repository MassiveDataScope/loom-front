import { ScriptedArrowQueryTransport } from "../../src/testing";
import { describeArrowQueryTransportContract } from "../../src/testing/vitest";

describeArrowQueryTransportContract(
  "ScriptedArrowQueryTransport",
  (scenario) => new ScriptedArrowQueryTransport(scenario),
);
