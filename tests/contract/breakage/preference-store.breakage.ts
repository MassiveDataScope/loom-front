import { MemoryPreferenceStore } from "../../../src/testing";
import { describePreferenceStoreContract } from "../../../src/testing/vitest";

/** Loads an empty string for a key it never saved. */
class EmptyStringPreferenceStore extends MemoryPreferenceStore {
  override load(key: string): string | null {
    return super.load(key) ?? "";
  }
}

/** Keeps the first value saved under a key and ignores the later ones. */
class FirstValuePreferenceStore extends MemoryPreferenceStore {
  override save(key: string, value: string): void {
    if (!this.entries.has(key)) super.save(key, value);
  }
}

/** Keeps one value for every key. */
class SingleSlotPreferenceStore extends MemoryPreferenceStore {
  override load(): string | null {
    return super.load("slot");
  }

  override save(_key: string, value: string): void {
    super.save("slot", value);
  }
}

describePreferenceStoreContract("EmptyStringPreferenceStore", () => new EmptyStringPreferenceStore());
describePreferenceStoreContract("FirstValuePreferenceStore", () => new FirstValuePreferenceStore());
describePreferenceStoreContract("SingleSlotPreferenceStore", () => new SingleSlotPreferenceStore());
