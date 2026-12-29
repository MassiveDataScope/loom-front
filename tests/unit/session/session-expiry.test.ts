import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionAccount } from "../../../src/core";
import { Session, SessionExpiry, type SessionExpiryOptions, type SessionTime } from "../../../src/session";
import {
  MemoryPersonActivity,
  MemorySessionClock,
  MemorySessionGateway,
  type MemorySessionClockOptions,
} from "../../../src/testing";
import { ManualTime } from "../../support/manual-time";

const ADA: SessionAccount = { id: "u-1", name: "Ada", roles: ["reader"] };
const BOB: SessionAccount = { id: "u-2", name: "Bob", roles: [] };
const MINUTE = 60;

/** A clock whose next answers a test may hold back. */
class SlowClock extends MemorySessionClock {
  isHeld = false;
  private readonly held: (() => void)[] = [];

  override loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    return this.hold(super.loadTime(signal));
  }

  override extend(signal: AbortSignal): Promise<SessionTime | null> {
    return this.hold(super.extend(signal));
  }

  release(): void {
    this.isHeld = false;
    for (const answer of this.held.splice(0)) answer();
  }

  private hold(answer: Promise<SessionTime | null>): Promise<SessionTime | null> {
    if (!this.isHeld) return answer;
    // A refusal held back is still to be told: it is not an unhandled one.
    answer.catch(() => undefined);
    return new Promise((resolve, reject) => this.held.push(() => void answer.then(resolve, reject)));
  }
}

interface DeskOptions extends Partial<SessionExpiryOptions> {
  readonly time?: ManualTime;
}

/** A product with one session, its server's clock and the person in front of it, all moved by hand. */
class Desk {
  readonly time: ManualTime;
  readonly gateway = new MemorySessionGateway({ account: ADA });
  readonly session = new Session({ gateway: this.gateway });
  readonly person = new MemoryPersonActivity();
  readonly clock: SlowClock;
  readonly expiry: SessionExpiry;

  constructor(server: MemorySessionClockOptions, { time = new ManualTime(), ...options }: DeskOptions) {
    this.time = time;
    this.clock = new SlowClock({ now: this.time.now, ...server });
    this.expiry = new SessionExpiry({
      session: this.session,
      clock: this.clock,
      activity: this.person,
      now: this.time.now,
      schedule: this.time.schedule,
      ...options,
    });
  }

  static async open(server: MemorySessionClockOptions = {}, options: DeskOptions = {}) {
    const desk = new Desk(server, options);
    await desk.session.start();
    await desk.settle();
    return desk;
  }

  /** Lets what was asked be answered. */
  async settle(): Promise<void> {
    for (let turn = 0; turn < 3; turn++) await new Promise((resolve) => setImmediate(resolve));
  }

  /** Time goes by second by second, with the answers arriving in between. */
  async pass(seconds: number): Promise<void> {
    for (let second = 0; second < seconds; second++) {
      this.time.advance(1000);
      await new Promise((resolve) => setImmediate(resolve));
    }
    await this.settle();
  }

  /** The laptop sleeps: time goes by and no timer fires. */
  sleep(seconds: number): void {
    this.time.advanceWithoutFiring(seconds * 1000);
  }

  async act(): Promise<void> {
    this.person.act();
    await this.settle();
  }

  async comeBack(): Promise<void> {
    this.person.show();
    await this.settle();
  }

  get shown() {
    return this.expiry.getSnapshot();
  }

  /** `[loadTime, extend]` calls so far. */
  get asked(): [number, number] {
    return [this.clock.loads, this.clock.extensions];
  }
}

afterEach(() => vi.useRealTimers());

describe("SessionExpiry, asking little", () => {
  it("reads the time once when a session opens, and then nothing until the warning is near", async () => {
    const desk = await Desk.open();
    expect(desk.asked).toEqual([1, 0]);
    await desk.pass(54 * MINUTE);
    expect(desk.asked).toEqual([1, 0]);
    expect(desk.shown.isWarning).toBe(false);
  });

  it("extends on the first activity, then at most once in five minutes, keeping the last one", async () => {
    const desk = await Desk.open();
    await desk.act();
    expect(desk.asked).toEqual([1, 1]);
    for (let second = 0; second < 10; second++) {
      await desk.pass(1);
      await desk.act();
    }
    expect(desk.asked).toEqual([1, 1]);
    await desk.pass(5 * MINUTE);
    expect(desk.asked).toEqual([1, 2]);
    await desk.pass(20 * MINUTE);
    expect(desk.asked).toEqual([1, 2]);
  });

  it("takes the interval it is given", async () => {
    const desk = await Desk.open({}, { extendEverySeconds: MINUTE });
    await desk.act();
    await desk.act();
    await desk.pass(MINUTE);
    expect(desk.asked).toEqual([1, 2]);
  });

  it("asks twelve times in an hour of steady work", async () => {
    const desk = await Desk.open();
    for (let second = 0; second < 60 * MINUTE; second += 10) {
      await desk.act();
      await desk.pass(10);
    }
    expect(desk.asked).toEqual([1, 12 + 1]);
    expect(desk.shown.isWarning).toBe(false);
  });

  it("asks three times in the hour nobody is there: before warning, in the last minute and at the end", async () => {
    const desk = await Desk.open();
    const before = desk.asked[0];
    await desk.pass(55 * MINUTE);
    expect(desk.asked).toEqual([before + 1, 0]);
    await desk.pass(4 * MINUTE);
    expect(desk.asked).toEqual([before + 2, 0]);
    desk.gateway.expire();
    await desk.pass(MINUTE);
    expect(desk.asked).toEqual([before + 3, 0]);
    expect(desk.session.getSnapshot().state).toBe("ended");
    await desk.pass(60 * MINUTE);
    expect(desk.asked).toEqual([before + 3, 0]);
  });
});

describe("SessionExpiry, warning", () => {
  it("warns five minutes before, once the server agrees, and counts down", async () => {
    const desk = await Desk.open();
    await desk.pass(55 * MINUTE - 1);
    expect(desk.shown.isWarning).toBe(false);
    await desk.pass(1);
    expect(desk.shown).toEqual({ isWarning: true, secondsLeft: 300, canExtend: true, isExtending: false });
    await desk.pass(10);
    expect(desk.shown.secondsLeft).toBe(290);
  });

  it("does not warn when another tab has extended meanwhile", async () => {
    const desk = await Desk.open();
    await desk.pass(30 * MINUTE);
    await desk.clock.extend(new AbortController().signal);
    await desk.pass(25 * MINUTE);
    expect(desk.shown.isWarning).toBe(false);
    await desk.pass(30 * MINUTE);
    expect(desk.shown.isWarning).toBe(true);
  });

  it("waits for the server's answer before warning, but not for ever", async () => {
    const desk = await Desk.open();
    await desk.pass(54 * MINUTE);
    desk.clock.isHeld = true;
    await desk.pass(MINUTE);
    expect(desk.shown.isWarning).toBe(false);
    await desk.pass(10);
    expect(desk.shown.isWarning).toBe(true);
    expect(desk.shown.secondsLeft).toBe(290);
  });

  it("still warns when the server cannot be reached, and does not keep trying", async () => {
    const desk = await Desk.open();
    desk.clock.setReachable(false);
    await desk.pass(55 * MINUTE);
    expect(desk.shown.isWarning).toBe(true);
    expect(desk.asked).toEqual([2, 0]);
    await desk.pass(3 * MINUTE);
    expect(desk.asked).toEqual([2, 0]);
  });

  it("does not take plain activity as an answer to it", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    const before = desk.asked;
    await desk.act();
    await desk.act();
    expect(desk.shown.isWarning).toBe(true);
    expect(desk.asked).toEqual(before);
  });

  it("goes away on extend, which it shows while under way and does not send twice", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    desk.clock.isHeld = true;
    desk.expiry.extend();
    desk.expiry.extend();
    expect(desk.shown.isExtending).toBe(true);
    desk.clock.release();
    await desk.settle();
    expect(desk.shown).toEqual({ isWarning: false, secondsLeft: 0, canExtend: true, isExtending: false });
    expect(desk.asked[1]).toBe(1);
  });

  it("stays when extending fails, to be tried again", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    desk.clock.setReachable(false);
    desk.expiry.extend();
    await desk.settle();
    expect(desk.shown).toMatchObject({ isWarning: true, isExtending: false });
  });

  it("goes away when the person returns and another tab had extended", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    await desk.clock.extend(new AbortController().signal);
    await desk.comeBack();
    expect(desk.shown.isWarning).toBe(false);
  });

  it("goes away by the last minute in a visible tab nobody touches, when another had extended", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    await desk.clock.extend(new AbortController().signal);
    await desk.pass(3 * MINUTE);
    expect(desk.shown.isWarning).toBe(false);
  });

  it("extends instead of warning a person who is there as the time runs short", async () => {
    const desk = await Desk.open();
    await desk.pass(54 * MINUTE);
    desk.clock.isHeld = true;
    await desk.pass(MINUTE);
    desk.person.act();
    desk.clock.release();
    await desk.settle();
    expect(desk.shown.isWarning).toBe(false);
    expect(desk.asked).toEqual([2, 1]);
  });
});

describe("SessionExpiry, with a session shorter than the warning", () => {
  it("does not extend once per round trip for a person who keeps typing", async () => {
    const desk = new Desk({ idleSeconds: 4 * MINUTE }, {});
    desk.clock.isHeld = true;
    await desk.session.start();
    await desk.settle();
    await desk.act();
    for (let trip = 0; trip < 3; trip++) {
      await desk.act();
      desk.clock.release();
      desk.clock.isHeld = true;
      await desk.settle();
    }
    expect(desk.asked).toEqual([1, 1]);
    expect(desk.shown.isWarning).toBe(true);
  });
});

describe("SessionExpiry, at the maximum length", () => {
  const nearMaximum = () => Desk.open({ idleSeconds: 60 * MINUTE, maxSeconds: 20 * MINUTE });

  it("says it cannot be extended, asks nothing to extend it, and ignores activity", async () => {
    const desk = await nearMaximum();
    await desk.act();
    await desk.pass(16 * MINUTE);
    expect(desk.shown).toMatchObject({ isWarning: true, canExtend: false });
    desk.expiry.extend();
    await desk.act();
    expect(desk.asked[1]).toBe(0);
    expect(desk.shown.isExtending).toBe(false);
  });

  it("can be dismissed for good, and the end still comes", async () => {
    const desk = await nearMaximum();
    await desk.pass(16 * MINUTE);
    desk.expiry.dismiss();
    expect(desk.shown.isWarning).toBe(false);
    await desk.comeBack();
    await desk.pass(MINUTE);
    expect(desk.shown.isWarning).toBe(false);
    desk.gateway.expire();
    await desk.pass(5 * MINUTE);
    expect(desk.session.getSnapshot()).toMatchObject({ state: "ended", endReason: "expired" });
  });

  it("cannot be dismissed while the session can still be extended", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    desk.expiry.dismiss();
    expect(desk.shown.isWarning).toBe(true);
  });
});

describe("SessionExpiry, with timers that fire early and a clock that moves while it is read", () => {
  /** As in a browser: a timer drops the fraction of its delay, and time goes by between two readings. */
  function openInBrowserTime(server: MemorySessionClockOptions, msPerReading: number): Promise<Desk> {
    const time = new ManualTime();
    let readings = 0;
    return Desk.open(server, {
      now: () => time.now() + ++readings * msPerReading,
      schedule: (callback, delayMs) => time.schedule(callback, Math.floor(delayMs)),
      time,
    });
  }

  it.each([0.03, 0.07, 0.11, 0.13, 0.17, 0.19, 0.23, 0.29, 0.31, 0.37])(
    "warns and hears of the end with nobody there, at %d ms a reading",
    async (msPerReading) => {
      const desk = await openInBrowserTime({ idleSeconds: 20 * MINUTE, maxSeconds: 6 * MINUTE }, msPerReading);
      const { loads } = desk.clock;
      await desk.pass(MINUTE + 1);
      expect(desk.shown).toMatchObject({ isWarning: true, canExtend: false });
      expect(desk.clock.loads).toBeGreaterThan(loads);

      const atWarning = desk.clock.loads;
      await desk.pass(5 * MINUTE + 1);
      expect(desk.shown.secondsLeft).toBe(0);
      expect(desk.clock.loads).toBeGreaterThan(atWarning);
    },
  );
});

describe("SessionExpiry, returning, hiding and sleeping", () => {
  it("asks on return only once five minutes have passed since the server confirmed the session", async () => {
    const desk = await Desk.open();
    await desk.pass(5 * MINUTE - 1);
    await desk.comeBack();
    expect(desk.asked).toEqual([1, 0]);
    await desk.pass(1);
    await desk.comeBack();
    await desk.comeBack();
    expect(desk.asked).toEqual([2, 0]);
  });

  it("counts a renewal of the session as a confirmation", async () => {
    const desk = await Desk.open();
    await desk.pass(10 * MINUTE);
    await desk.session.renew(desk.session.epoch);
    await desk.comeBack();
    expect(desk.asked).toEqual([1, 0]);
  });

  it("finds on return that the session was closed from another product, and lets the session end itself", async () => {
    const desk = await Desk.open();
    await desk.pass(6 * MINUTE);
    desk.clock.end();
    desk.gateway.expire();
    await desk.comeBack();
    expect(desk.session.getSnapshot()).toMatchObject({ state: "ended", endReason: "expired" });
  });

  it("ends nothing on its own word when only the clock says there is no session", async () => {
    const desk = await Desk.open();
    await desk.pass(6 * MINUTE);
    desk.clock.end();
    await desk.comeBack();
    expect(desk.session.getSnapshot().state).toBe("open");
    expect(desk.gateway.loads).toBe(2);
  });

  it("asks nothing while hidden, not even as the warning falls due, and asks on return", async () => {
    const desk = await Desk.open();
    desk.person.hide();
    await desk.pass(57 * MINUTE);
    expect(desk.asked).toEqual([1, 0]);
    expect(desk.shown.isWarning).toBe(false);
    await desk.comeBack();
    expect(desk.asked).toEqual([2, 0]);
    expect(desk.shown).toMatchObject({ isWarning: true, secondsLeft: 180 });
  });

  it("reads nothing for a session that opens in a hidden tab until it is seen", async () => {
    const desk = await Desk.open();
    await desk.session.signOut();
    desk.person.hide();
    desk.gateway.signIn(ADA);
    await desk.session.start();
    await desk.settle();
    expect(desk.asked).toEqual([1, 0]);
    await desk.comeBack();
    expect(desk.asked).toEqual([2, 0]);
  });

  it("sends the last activity of an interval even if the tab was hidden meanwhile", async () => {
    const desk = await Desk.open();
    await desk.act();
    await desk.pass(MINUTE);
    await desk.act();
    desk.person.hide();
    await desk.pass(5 * MINUTE);
    expect(desk.asked).toEqual([1, 2]);
  });

  it("forgets activity from before the laptop slept", async () => {
    const desk = await Desk.open();
    await desk.act();
    await desk.pass(MINUTE);
    await desk.act();
    desk.sleep(30 * MINUTE);
    // The timer of the interval, firing late as it does after a sleep.
    desk.time.fireEarly();
    await desk.settle();
    expect(desk.asked).toEqual([1, 1]);
  });

  it("asks before saying anything when it wakes past the deadline, and believes the server", async () => {
    const desk = await Desk.open();
    desk.sleep(70 * MINUTE);
    desk.gateway.expire();
    desk.clock.isHeld = true;
    await desk.comeBack();
    expect(desk.shown).toMatchObject({ isWarning: true, secondsLeft: 0 });
    expect(desk.session.getSnapshot().state).toBe("open");
    desk.clock.release();
    await desk.settle();
    expect(desk.session.getSnapshot().state).toBe("ended");
  });

  it("drops the warning on waking when the server still has time", async () => {
    const desk = await Desk.open();
    await desk.pass(MINUTE);
    desk.sleep(58 * MINUTE);
    await desk.clock.extend(new AbortController().signal);
    await desk.act();
    expect(desk.shown.isWarning).toBe(false);
  });

  it("asks once at the end, and does not end the session on the browser's word", async () => {
    const desk = await Desk.open();
    desk.clock.setReachable(false);
    await desk.pass(62 * MINUTE);
    expect(desk.asked).toEqual([4, 0]);
    expect(desk.shown).toMatchObject({ isWarning: true, secondsLeft: 0 });
    expect(desk.session.getSnapshot().state).toBe("open");
    await desk.pass(10 * MINUTE);
    expect(desk.asked).toEqual([4, 0]);
  });

  it("changes nothing on a failed answer, and tries again at the next activity", async () => {
    const desk = await Desk.open();
    desk.clock.setReachable(false);
    await desk.act();
    await desk.pass(20 * MINUTE);
    expect(desk.asked).toEqual([1, 1]);
    desk.clock.setReachable(true);
    await desk.act();
    expect(desk.asked).toEqual([1, 2]);
  });
});

describe("SessionExpiry, once the server can be reached again", () => {
  it("asks about the end again on activity, half a minute after a failure and not before", async () => {
    const desk = await Desk.open();
    desk.clock.setReachable(false);
    await desk.pass(60 * MINUTE);
    const [loads] = desk.asked;
    for (let move = 0; move < 5; move++) await desk.act();
    expect(desk.asked[0]).toBe(loads);
    desk.clock.setReachable(true);
    desk.gateway.expire();
    await desk.pass(30);
    for (let move = 0; move < 5; move++) await desk.act();
    expect(desk.asked[0]).toBe(loads + 1);
    expect(desk.session.getSnapshot().state).toBe("ended");
  });

  it("extends on the activity that follows a failure, half a minute later and not five", async () => {
    const desk = await Desk.open();
    desk.clock.setReachable(false);
    await desk.act();
    expect(desk.asked[1]).toBe(1);
    desk.clock.setReachable(true);
    for (let second = 0; second < 29; second++) {
      await desk.act();
      await desk.pass(1);
    }
    expect(desk.asked[1]).toBe(1);
    await desk.act();
    await desk.pass(1);
    expect(desk.asked[1]).toBe(2);
    await desk.act();
    await desk.pass(4 * MINUTE);
    expect(desk.asked[1]).toBe(2);
  });
});

describe("SessionExpiry, with activity from before a sleep", () => {
  async function sleptAfterActing(minutes: number) {
    const desk = await Desk.open();
    await desk.act();
    await desk.pass(MINUTE);
    await desk.act();
    desk.sleep(minutes * MINUTE);
    return desk;
  }

  it("warns when the time runs short, rather than extend for nobody", async () => {
    const desk = await sleptAfterActing(30);
    desk.time.fireEarly();
    await desk.pass(24 * MINUTE);
    expect(desk.asked).toEqual([2, 1]);
    expect(desk.shown.isWarning).toBe(true);
  });

  it("does not extend for a person who only comes back", async () => {
    const desk = await sleptAfterActing(55);
    await desk.comeBack();
    expect(desk.asked).toEqual([2, 1]);
    expect(desk.shown.isWarning).toBe(true);
  });
});

describe("SessionExpiry, once the browser's credential is another person's", () => {
  it("asks nothing in the name of the one before, and has the session find out", async () => {
    const desk = await Desk.open();
    desk.gateway.signIn(BOB);
    await desk.act();
    expect(desk.clock.extensions).toBe(0);
    expect(desk.session.getSnapshot().account).toEqual(BOB);
  });

  it("does not take for this session an answer that arrives after the change", async () => {
    const desk = await Desk.open();
    desk.clock.isHeld = true;
    await desk.pass(55 * MINUTE);
    desk.gateway.signIn(BOB);
    desk.clock.release();
    await desk.settle();
    expect(desk.session.getSnapshot().account).toEqual(BOB);
  });

  it("has the session find out also when the question is refused after the change", async () => {
    const desk = await Desk.open();
    desk.clock.setReachable(false);
    desk.clock.isHeld = true;
    await desk.act();
    desk.gateway.signIn(BOB);
    desk.clock.release();
    await desk.settle();
    expect(desk.session.getSnapshot().account).toEqual(BOB);
  });

  it("does not try again on every movement while the account cannot be read", async () => {
    const desk = await Desk.open();
    desk.gateway.signIn(BOB);
    desk.gateway.setReachable(false);
    for (let move = 0; move < 10; move++) await desk.act();
    expect(desk.gateway.loads).toBe(2);
    expect(desk.asked).toEqual([1, 0]);
  });
});

describe("SessionExpiry, with a server in trouble", () => {
  it("warns a person at work whose extension hangs, without sending another", async () => {
    const desk = await Desk.open();
    await desk.pass(54 * MINUTE + 55);
    desk.clock.isHeld = true;
    for (let second = 0; second < 40; second++) {
      await desk.act();
      await desk.pass(1);
    }
    expect(desk.asked[1]).toBe(1);
    expect(desk.shown.isWarning).toBe(true);
  });

  it("remembers that the server said it was over when the account could not be read", async () => {
    const desk = await Desk.open();
    await desk.pass(6 * MINUTE);
    desk.clock.end();
    desk.gateway.setReachable(false);
    await desk.comeBack();
    expect(desk.shown).toMatchObject({ isWarning: true, secondsLeft: 0 });
    expect(desk.session.getSnapshot().state).toBe("open");
    desk.gateway.setReachable(true);
    desk.gateway.expire();
    await desk.comeBack();
    expect(desk.session.getSnapshot().state).toBe("ended");
  });
});

describe("SessionExpiry, with the session", () => {
  it("stops everything when the session ends, and starts again with the next one", async () => {
    const desk = await Desk.open();
    await desk.pass(56 * MINUTE);
    await desk.session.signOut();
    expect(desk.shown.isWarning).toBe(false);
    expect(desk.time.pendingDelays).toEqual([]);
    await desk.act();
    await desk.comeBack();
    expect(desk.asked).toEqual([2, 0]);

    desk.gateway.signIn(ADA);
    desk.clock.restart();
    await desk.session.start();
    await desk.settle();
    expect(desk.asked).toEqual([3, 0]);
    await desk.act();
    expect(desk.asked).toEqual([3, 1]);
  });

  it("drops an answer that arrives after the session ended", async () => {
    const desk = await Desk.open();
    await desk.pass(54 * MINUTE);
    desk.clock.isHeld = true;
    await desk.pass(MINUTE);
    await desk.session.signOut();
    desk.clock.release();
    await desk.settle();
    expect(desk.shown.isWarning).toBe(false);
    expect(desk.time.pendingDelays).toEqual([]);
  });

  it("waits for a session before asking anything", async () => {
    const time = new ManualTime();
    const clock = new MemorySessionClock({ now: time.now });
    const session = new Session({ gateway: new MemorySessionGateway() });
    const person = new MemoryPersonActivity();
    new SessionExpiry({ session, clock, activity: person, now: time.now, schedule: time.schedule });
    person.act();
    person.show();
    expect([clock.loads, clock.extensions, time.pendingDelays.length]).toEqual([0, 0, 0]);
  });

  it("lets go of everything on dispose", async () => {
    const desk = await Desk.open();
    await desk.act();
    await desk.act();
    desk.expiry.dispose();
    expect(desk.time.pendingDelays).toEqual([]);
    await desk.act();
    await desk.session.signOut();
    desk.gateway.signIn(ADA);
    await desk.session.start();
    await desk.settle();
    expect(desk.asked).toEqual([1, 1]);
  });

  it("leaves no timer behind when a listener disposes of it", async () => {
    const desk = await Desk.open();
    desk.expiry.subscribe(() => desk.expiry.dispose());
    await desk.pass(56 * MINUTE);
    expect(desk.time.pendingDelays).toEqual([]);
  });

  it("tells its listeners of changes only, until they leave", async () => {
    const desk = await Desk.open();
    const listener = vi.fn();
    const leave = desk.expiry.subscribe(listener);
    const before = desk.shown;
    await desk.pass(10 * MINUTE);
    expect(listener).not.toHaveBeenCalled();
    expect(desk.shown).toBe(before);
    await desk.pass(45 * MINUTE);
    expect(listener).toHaveBeenCalled();
    leave();
    listener.mockClear();
    await desk.pass(5);
    expect(listener).not.toHaveBeenCalled();
  });

  it("counts with a clock that runs on while the computer sleeps, when none is given", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
    const gateway = new MemorySessionGateway({ account: ADA });
    const session = new Session({ gateway });
    const person = new MemoryPersonActivity();
    const clock = new MemorySessionClock();
    const expiry = new SessionExpiry({ session, clock, activity: person });
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    // The wall clock jumps and the steady one does not, as after sleeping.
    vi.setSystemTime(Date.now() + 57 * MINUTE * 1000);
    person.show();
    await vi.advanceTimersByTimeAsync(0);
    expect(expiry.getSnapshot()).toMatchObject({ isWarning: true, secondsLeft: 180 });
    // And a wall clock set back gains the session nothing.
    vi.setSystemTime(Date.now() - 30 * MINUTE * 1000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(expiry.getSnapshot().secondsLeft).toBe(120);
    expiry.dispose();
  });
});
