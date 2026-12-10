import { afterEach, beforeEach, vi } from "vitest";
import { LocalStoragePreferenceStore } from "../../src/ui";
import { MemoryPreferenceStore } from "../../src/testing";
import { describePreferenceStoreContract } from "../../src/testing/vitest";
import { MemoryStorage } from "../support/preference-doubles";

beforeEach(() => vi.stubGlobal("localStorage", new MemoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describePreferenceStoreContract("MemoryPreferenceStore", () => new MemoryPreferenceStore());
describePreferenceStoreContract("LocalStoragePreferenceStore", () => new LocalStoragePreferenceStore());
