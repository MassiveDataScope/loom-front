import { MemorySessionClock } from "../../src/testing/session-time-doubles";
import { describeSessionClockContract } from "../../src/testing/vitest/session-clock.contract";
import { ManualTime } from "../support/manual-time";

describeSessionClockContract("MemorySessionClock", () => {
  const time = new ManualTime();
  const clock = new MemorySessionClock({ now: time.now });
  return {
    clock,
    passTime: (seconds) => time.advance(seconds * 1000),
    end: () => clock.end(),
    setReachable: (isReachable) => clock.setReachable(isReachable),
  };
});
