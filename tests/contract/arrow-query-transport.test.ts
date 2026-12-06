import { describeArrowQueryTransportContract, ScriptedArrowQueryTransport } from "../../src/testing";

describeArrowQueryTransportContract("ScriptedArrowQueryTransport", (scenario) => new ScriptedArrowQueryTransport(scenario));
