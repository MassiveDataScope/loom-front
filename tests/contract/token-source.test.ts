import { MemoryTokenSource } from "../../src/testing";
import { describeTokenSourceContract } from "../../src/testing/vitest";

describeTokenSourceContract("MemoryTokenSource", (token) => new MemoryTokenSource(token));
