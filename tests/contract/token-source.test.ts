import { describeTokenSourceContract, MemoryTokenSource } from "../../src/testing";

describeTokenSourceContract("MemoryTokenSource", (token) => new MemoryTokenSource(token));
