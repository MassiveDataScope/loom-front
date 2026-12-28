import { MemorySessionTabs } from "../../../src/testing/session-doubles";
import { describeSessionTabsContract } from "../../../src/testing/vitest/session-tabs.contract";
import type { SessionChange } from "../../../src/session/session-tabs";

/** Says every end is an expiry. */
class ForgetsReasonTabs extends MemorySessionTabs {
  protected override receive(change: SessionChange): void {
    super.receive(change.kind === "ended" ? { kind: "ended", reason: "expired" } : change);
  }
}

/** Tells its own listeners too. */
class HearsItselfTabs extends MemorySessionTabs {
  override announce(change: SessionChange): void {
    super.announce(change);
    queueMicrotask(() => this.receive(change));
  }
}

/** Never lets a listener leave. */
class ClingyTabs extends MemorySessionTabs {
  override onChange(listener: (change: SessionChange) => void): () => void {
    super.onChange(listener);
    return () => undefined;
  }
}

/** Stops at the first listener that throws. */
class FragileTabs extends MemorySessionTabs {
  protected override receive(change: SessionChange): void {
    try {
      for (const listener of this.listeners) listener(change);
    } catch {
      // The rest are never told.
    }
  }
}

/** Loses the number a task gives. */
class LosesValueTabs extends MemorySessionTabs {
  override async takeTurn<T>(task: () => Promise<T>): Promise<T> {
    const value = await super.takeTurn(task);
    return (typeof value === "number" ? undefined : value) as T;
  }
}

/** Lets every task run at once. */
class NoTurnTabs extends MemorySessionTabs {
  override takeTurn<T>(task: () => Promise<T>): Promise<T> {
    return task();
  }
}

/** Keeps the turn once a task failed in it. */
class KeepsTurnTabs extends MemorySessionTabs {
  override takeTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.bus.turn.then(task);
    this.bus.turn = result;
    return result;
  }
}

for (const Variant of [
  ForgetsReasonTabs,
  HearsItselfTabs,
  ClingyTabs,
  FragileTabs,
  LosesValueTabs,
  NoTurnTabs,
  KeepsTurnTabs,
])
  describeSessionTabsContract(Variant.name, () => {
    const first = new Variant();
    return { open: () => first.join() };
  });
