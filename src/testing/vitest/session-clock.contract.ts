import { describe, expect, it } from "vitest";
import type { SessionClock, SessionTime } from "../../session/index.js";

/** A clock over a server a test can move. */
export interface SessionClockHarness {
  readonly clock: SessionClock;
  /** Lets time pass at the server. */
  passTime(seconds: number): void | Promise<void>;
  /** The server ends the session. */
  end(): void | Promise<void>;
  setReachable(isReachable: boolean): void | Promise<void>;
}

/** Builds a clock over a session just begun, with more than ten minutes of use left and a later maximum. */
export type SessionClockFactory = () => SessionClockHarness;

/** What every `SessionClock` promises (its TSDoc), for the double and a product's own. */
export function describeSessionClockContract(name: string, makeHarness: SessionClockFactory): void {
  describe(`${name} honours the SessionClock contract`, () => {
    const signal = () => new AbortController().signal;
    const aborted = () => AbortSignal.abort();
    const timeOf = async (work: Promise<SessionTime | null>): Promise<SessionTime> => {
      const time = await work;
      expect(time).not.toBeNull();
      return time!;
    };

    it("answers the seconds left, by use and at most", async () => {
      const time = await timeOf(makeHarness().clock.loadTime(signal()));
      expect(time.idleSeconds).toBeGreaterThan(600);
      expect(time.maxSeconds).toBeGreaterThan(time.idleSeconds);
    });

    it("extends nothing when it only reads", async () => {
      const { clock, passTime } = makeHarness();
      const before = await timeOf(clock.loadTime(signal()));
      await passTime(100);
      await clock.loadTime(signal());
      const after = await timeOf(clock.loadTime(signal()));
      expect(after.idleSeconds).toBe(before.idleSeconds - 100);
      expect(after.maxSeconds).toBe(before.maxSeconds - 100);
    });

    it("starts the idle time over on extending, and leaves the maximum where it was", async () => {
      const { clock, passTime } = makeHarness();
      const before = await timeOf(clock.loadTime(signal()));
      await passTime(100);
      const extended = await timeOf(clock.extend(signal()));
      expect(extended).toEqual({ idleSeconds: before.idleSeconds, maxSeconds: before.maxSeconds - 100 });
    });

    it("answers null to both once the session has ended", async () => {
      const { clock, end } = makeHarness();
      await end();
      await expect(clock.loadTime(signal())).resolves.toBeNull();
      await expect(clock.extend(signal())).resolves.toBeNull();
    });

    it("rejects what it cannot know, rather than answering null", async () => {
      const { clock, setReachable } = makeHarness();
      await setReachable(false);
      await expect(clock.loadTime(signal())).rejects.toThrow();
      await expect(clock.extend(signal())).rejects.toThrow();
    });

    it("rejects a call whose signal has already aborted, sending nothing", async () => {
      const { clock, passTime } = makeHarness();
      const before = await timeOf(clock.loadTime(signal()));
      await passTime(100);
      await expect(clock.loadTime(aborted())).rejects.toThrow();
      await expect(clock.extend(aborted())).rejects.toThrow();
      const after = await timeOf(clock.loadTime(signal()));
      expect(after.idleSeconds).toBe(before.idleSeconds - 100);
    });
  });
}
