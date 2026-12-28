import type { SessionTime } from "../../../src/session/session-clock";
import { MemorySessionClock } from "../../../src/testing/session-time-doubles";
import { describeSessionClockContract } from "../../../src/testing/vitest/session-clock.contract";
import { ManualTime } from "../../support/manual-time";

/** Says the maximum is what is left by use. */
class NoMaximumClock extends MemorySessionClock {
  override async loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    const time = await super.loadTime(signal);
    return time && { idleSeconds: time.idleSeconds, maxSeconds: time.idleSeconds };
  }
}

/** Takes a reading for use. */
class ReadingExtendsClock extends MemorySessionClock {
  override async loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    signal.throwIfAborted();
    return super.extend(signal);
  }
}

/** Never starts the idle time over. */
class NeverExtendsClock extends MemorySessionClock {
  override extend(signal: AbortSignal): Promise<SessionTime | null> {
    return super.loadTime(signal);
  }
}

/** Goes on counting for a session that ended. */
class OutlivesEndClock extends MemorySessionClock {
  override end(): void {}
}

/** Says the session is over when it cannot tell. */
class OfflineMeansOverClock extends MemorySessionClock {
  override loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    return super.loadTime(signal).catch(() => (signal.aborted ? Promise.reject(signal.reason) : null));
  }
}

/** Sends what was already cancelled. */
class DeafToAbortClock extends MemorySessionClock {
  override loadTime(): Promise<SessionTime | null> {
    return super.loadTime(new AbortController().signal);
  }
}

for (const Variant of [
  NoMaximumClock,
  ReadingExtendsClock,
  NeverExtendsClock,
  OutlivesEndClock,
  OfflineMeansOverClock,
  DeafToAbortClock,
])
  describeSessionClockContract(Variant.name, () => {
    const time = new ManualTime();
    const clock = new Variant({ now: time.now });
    return {
      clock,
      passTime: (seconds) => time.advance(seconds * 1000),
      end: () => clock.end(),
      setReachable: (isReachable) => clock.setReachable(isReachable),
    };
  });
