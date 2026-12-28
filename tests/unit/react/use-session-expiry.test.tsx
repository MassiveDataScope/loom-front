// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useSession, useSessionExpiry } from "../../../src/react";
import { Session, SessionExpiry } from "../../../src/session";
import { MemoryPersonActivity, MemorySessionClock, MemorySessionGateway } from "../../../src/testing";
import { ManualTime } from "../../support/manual-time";

afterEach(cleanup);

describe("useSession and useSessionExpiry", () => {
  it("draw the session and its closing warning, and follow their changes", async () => {
    const time = new ManualTime();
    const gateway = new MemorySessionGateway({ account: { id: "u-1", name: "Ada", roles: [] } });
    const session = new Session({ gateway });
    const clock = new MemorySessionClock({ now: time.now, idleSeconds: 200 });
    const activity = new MemoryPersonActivity();
    const expiry = new SessionExpiry({ session, clock, activity, now: time.now, schedule: time.schedule });
    function Probe() {
      const { state, account } = useSession(session);
      const { isWarning, secondsLeft } = useSessionExpiry(expiry);
      return <output>{`${state} ${account?.name ?? "nobody"} ${isWarning} ${secondsLeft}`}</output>;
    }
    render(<Probe />);
    const shown = () => screen.getByRole("status").textContent;
    expect(shown()).toBe("checking nobody false 0");

    await act(async () => {
      await session.start();
      await new Promise((resolve) => setImmediate(resolve));
    });
    expect(shown()).toBe("open Ada true 200");

    act(() => time.advance(1000));
    expect(shown()).toBe("open Ada true 199");

    await act(() => session.signOut());
    expect(shown()).toBe("ended nobody false 0");
    expiry.dispose();
  });
});
