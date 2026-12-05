import { afterEach, beforeEach, vi } from "vitest";
import { LocalStoragePreferenceStore } from "../../src/ui";
import { MemoryPreferenceStore, memoryStorage } from "../support/preference-doubles";
import { describePreferenceStoreContract } from "./preference-store.contract";

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describePreferenceStoreContract("MemoryPreferenceStore", () => new MemoryPreferenceStore());
describePreferenceStoreContract("LocalStoragePreferenceStore", () => new LocalStoragePreferenceStore());
