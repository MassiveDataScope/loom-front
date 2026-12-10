// @vitest-environment jsdom
import { StrictMode, useEffect } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryController, QueryExecution } from "../../../src/arrow";
import { useQuerySession, type QuerySession } from "../../../src/react";

afterEach(cleanup);

/** A `QueryController` whose `run` only moves to `starting`; it exposes its listeners to check unsubscription. */
class FakeQueryController implements QueryController {
  readonly listeners = new Set<() => void>();
  readonly cancel = vi.fn();
  readonly destroy = vi.fn();
  readonly run = vi.fn(() => {
    this.state = { kind: "starting", generation: 1 };
    this.listeners.forEach((listener) => listener());
    return 1;
  });
  private state: QueryExecution = { kind: "idle" };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;
}

type ProbeSession = QuerySession<{ id: number; alive: boolean }> & {
  controller: FakeQueryController;
  listeners: Set<() => void>;
};

/** Renders what `useQuerySession` exposes over `factory`, with buttons to run and cancel. */
function Probe({ factory }: { readonly factory: () => ProbeSession }) {
  const { state, run, cancel, resource } = useQuerySession(factory);
  return (
    <div>
      <output data-testid="state">{state.kind}</output>
      <output data-testid="resource">{resource ? `${resource.id}:${String(resource.alive)}` : "none"}</output>
      <button onClick={() => run("select 1", { maxRows: 3 })}>run</button>
      <button onClick={cancel}>cancel</button>
    </div>
  );
}

/** A session factory that records every session it builds, and the probe bound to it. */
class SessionFixture {
  readonly sessions: ProbeSession[] = [];
  readonly factory = vi.fn(() => this.createSession());
  readonly Probe = () => <Probe factory={this.factory} />;

  private createSession(): ProbeSession {
    const controller = new FakeQueryController();
    const resource = { id: this.sessions.length + 1, alive: true };
    const session = {
      controller,
      listeners: controller.listeners,
      resource,
      dispose: vi.fn(() => void (resource.alive = false)),
    };
    this.sessions.push(session);
    return session;
  }
}

describe("useQuerySession", () => {
  it("creates the session on mount, never runs by itself, and disposes it on unmount", () => {
    const { sessions, factory, Probe } = new SessionFixture();
    const view = render(<Probe />);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(sessions[0]?.controller.run).not.toHaveBeenCalled();
    expect(screen.getByTestId("state").textContent).toBe("idle");
    expect(screen.getByTestId("resource").textContent).toBe("1:true");

    view.unmount();
    expect(sessions[0]?.dispose).toHaveBeenCalledTimes(1);
  });

  it("survives the StrictMode double mount with a live resource and no leaked session", () => {
    const { sessions, Probe } = new SessionFixture();
    const view = render(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );

    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.dispose).toHaveBeenCalledTimes(1);
    expect(sessions[1]?.dispose).not.toHaveBeenCalled();
    expect(screen.getByTestId("resource").textContent).toBe("2:true");
    expect(sessions[0]?.listeners.size).toBe(0);

    view.unmount();
    expect(sessions[1]?.dispose).toHaveBeenCalledTimes(1);
    expect(sessions[1]?.listeners.size).toBe(0);
  });

  it("drives the live controller and re-renders on its notifications", () => {
    const { sessions, Probe } = new SessionFixture();
    render(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );

    act(() => screen.getByText("run").click());
    expect(sessions[1]?.controller.run).toHaveBeenCalledWith("select 1", { maxRows: 3 });
    expect(sessions[0]?.controller.run).not.toHaveBeenCalled();
    expect(screen.getByTestId("state").textContent).toBe("starting");

    act(() => screen.getByText("cancel").click());
    expect(sessions[1]?.controller.cancel).toHaveBeenCalledTimes(1);
  });
});

describe("useQuerySession view.isCompletedFor", () => {
  function settledProbe(state: QueryExecution) {
    const controller: QueryController = {
      run: vi.fn(() => 1),
      cancel: vi.fn(),
      destroy: vi.fn(),
      subscribe: () => () => undefined,
      getState: () => state,
    };
    const factory = () => ({ controller, resource: null, dispose: vi.fn() });

    function Probe({ generation }: { readonly generation: number | null }) {
      const view = useQuerySession(factory);
      return <output data-testid="settled">{String(view.isCompletedFor(generation))}</output>;
    }
    return Probe;
  }

  const COMPLETED: QueryExecution = {
    kind: "completed",
    generation: 1,
    queryId: "q-1",
    status: { state: "completed", rows: 1, isTruncated: false },
  };

  it("is true only for the completed state matching the given generation", () => {
    const Probe = settledProbe(COMPLETED);
    const view = render(<Probe generation={1} />);
    expect(screen.getByTestId("settled").textContent).toBe("true");

    view.rerender(<Probe generation={2} />);
    expect(screen.getByTestId("settled").textContent).toBe("false");

    view.rerender(<Probe generation={null} />);
    expect(screen.getByTestId("settled").textContent).toBe("false");
  });

  it("is false while the run is still in flight", () => {
    const Probe = settledProbe({ kind: "streaming", generation: 1, queryId: "q-1" });
    render(<Probe generation={1} />);
    expect(screen.getByTestId("settled").textContent).toBe("false");
  });
});

describe("useQuerySession readiness (architecture review)", () => {
  it("is not ready on the first render and runs a query on mount once it is", () => {
    const { sessions, factory } = new SessionFixture();
    const readiness: boolean[] = [];
    function RunOnMount() {
      const { isReady, run } = useQuerySession(factory);
      readiness.push(isReady);
      useEffect(() => {
        if (isReady) run("select 1");
      }, [isReady, run]);
      return null;
    }
    render(<RunOnMount />);

    expect(readiness[0]).toBe(false);
    expect(readiness.at(-1)).toBe(true);
    expect(sessions[0]?.controller.run).toHaveBeenCalledTimes(1);
  });
});
