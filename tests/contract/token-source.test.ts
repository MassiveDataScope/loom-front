import { MemoryTokenSource } from "../support/credential-doubles";
import { describeTokenSourceContract } from "./token-source.contract";

describeTokenSourceContract("MemoryTokenSource", (token) => new MemoryTokenSource(token));
