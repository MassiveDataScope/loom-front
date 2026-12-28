import { MemoryPersonActivity } from "../../../src/testing/session-time-doubles";
import { describePersonActivityContract } from "../../../src/testing/vitest/person-activity.contract";

/** Says where the person was. */
class TellsMoreActivity extends MemoryPersonActivity {
  override onActivity(listener: (...about: unknown[]) => void): () => void {
    return super.onActivity(() => listener("keydown"));
  }
}

/** Takes coming back for activity. */
class ReturnIsActivity extends MemoryPersonActivity {
  override show(): void {
    super.show();
    this.act();
  }
}

/** Says it can be seen when it cannot. */
class AlwaysVisibleActivity extends MemoryPersonActivity {
  override hide(): void {
    super.hide();
    this.isVisible = true;
  }
}

/** Never lets a listener leave. */
class ClingyActivity extends MemoryPersonActivity {
  override onActivity(listener: () => void): () => void {
    super.onActivity(listener);
    return () => undefined;
  }
}

/** Stops at the first listener that throws. */
class FragileActivity extends MemoryPersonActivity {
  private readonly own: (() => void)[] = [];

  override onActivity(listener: () => void): () => void {
    this.own.push(listener);
    return () => void this.own.splice(this.own.indexOf(listener), 1);
  }

  override act(): void {
    try {
      for (const listener of this.own) listener();
    } catch {
      // The rest are never told.
    }
  }
}

for (const Variant of [TellsMoreActivity, ReturnIsActivity, AlwaysVisibleActivity, ClingyActivity, FragileActivity])
  describePersonActivityContract(Variant.name, () => {
    const activity = new Variant();
    return { activity, act: () => activity.act(), leave: () => activity.hide(), comeBack: () => activity.show() };
  });
