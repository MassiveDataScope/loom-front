import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Session, SessionExpiry } from "../../../src/session";
import { MemoryPersonActivity, MemorySessionClock, MemorySessionGateway } from "../../../src/testing";
import { ManualTime } from "../../support/manual-time";

const HAPPENINGS = ["act", "hide", "return", "extend", "dismiss", "cut", "restore", "end"] as const;
type Happening = (typeof HAPPENINGS)[number] | { readonly pass: number } | { readonly sleep: number };

/** A session with its expiry, to which anything may happen in any order. */
class Desk {
  readonly time = new ManualTime();
  readonly person = new MemoryPersonActivity();
  readonly clock: MemorySessionClock;
  readonly expiry: SessionExpiry;
  private readonly session = new Session({
    gateway: new MemorySessionGateway({ account: { id: "u-1", name: "Ada", roles: [] } }),
  });

  constructor(idleSeconds: number, maxSeconds: number) {
    const { now, schedule } = this.time;
    this.clock = new MemorySessionClock({ now, idleSeconds, maxSeconds });
    this.expiry = new SessionExpiry({ session: this.session, clock: this.clock, activity: this.person, now, schedule });
  }

  async open(): Promise<void> {
    await this.session.start();
    await this.settle();
  }

  async meet(happening: Happening): Promise<void> {
    if (typeof happening === "string") this.does[happening]();
    else if ("pass" in happening) this.time.advance(happening.pass * 1000);
    else this.time.advanceWithoutFiring(happening.sleep * 1000);
    await this.settle();
  }

  settle(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
  }

  private readonly does: Record<(typeof HAPPENINGS)[number], () => void> = {
    act: () => this.person.act(),
    hide: () => this.person.hide(),
    return: () => this.person.show(),
    extend: () => this.expiry.extend(),
    dismiss: () => this.expiry.dismiss(),
    cut: () => this.clock.setReachable(false),
    restore: () => this.clock.setReachable(true),
    end: () => this.clock.end(),
  };
}

const seconds = fc.integer({ min: 1, max: 900 });
const happening: fc.Arbitrary<Happening> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...HAPPENINGS) },
  { weight: 2, arbitrary: fc.record({ pass: seconds }) },
  { weight: 1, arbitrary: fc.record({ sleep: seconds }) },
);
const life = [seconds, seconds, fc.array(happening, { maxLength: 30 })] as const;

describe("SessionExpiry, whatever happens and in whatever order", () => {
  it("shows only what makes sense, and never takes activity as an answer to the warning", async () => {
    await fc.assert(
      fc.asyncProperty(...life, async (idle, max, happenings) => {
        const desk = new Desk(idle, max);
        await desk.open();
        for (const next of happenings) {
          const { isWarning } = desk.expiry.getSnapshot();
          const { extensions } = desk.clock;
          await desk.meet(next);

          const shown = desk.expiry.getSnapshot();
          if (!shown.isWarning) expect(shown.secondsLeft).toBe(0);
          if (shown.isExtending) expect(shown.canExtend).toBe(true);
          if (isWarning && next === "act") expect(desk.clock.extensions).toBe(extensions);
        }
      }),
    );
  });

  it("leaves no timer and asks nothing more once disposed of", async () => {
    await fc.assert(
      fc.asyncProperty(...life, async (idle, max, happenings) => {
        const desk = new Desk(idle, max);
        await desk.open();
        for (const next of happenings) await desk.meet(next);

        desk.expiry.dispose();
        await desk.settle();
        const { loads, extensions } = desk.clock;
        for (const next of ["act", "return", "extend", { pass: 900 }] as const) await desk.meet(next);

        expect(desk.time.pendingDelays).toEqual([]);
        expect([desk.clock.loads, desk.clock.extensions]).toEqual([loads, extensions]);
      }),
    );
  });
});
