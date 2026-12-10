import { beforeEach } from "vitest";
import { describePreferenceStoreContract } from "@massivedatascope/loom-front/testing/vitest";
import { SessionStoragePreferenceStore } from "./session-storage-preference-store";

beforeEach(() => sessionStorage.clear());

describePreferenceStoreContract("SessionStoragePreferenceStore", () => new SessionStoragePreferenceStore());
