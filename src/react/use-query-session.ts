import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { QueryController, QueryExecution, QueryStatus, RunOptions } from "../arrow/query-execution.js";

export interface QuerySession<Resource, TStatus extends QueryStatus = QueryStatus> {
  readonly controller: QueryController<TStatus>;
  /** Whatever the controller feeds, typically the result buffer the grid reads. */
  readonly resource: Resource;
  /** Must destroy the controller first and then release the resource. */
  dispose(): void;
}

export interface QuerySessionView<Resource, TStatus extends QueryStatus = QueryStatus> {
  readonly state: QueryExecution<TStatus>;
  readonly resource: Resource | null;
  /** Whether the session exists: false on the first render, before the mount effect has created it. */
  readonly isReady: boolean;
  /** Returns the generation started, or null (and runs nothing) while `isReady` is false. */
  run(sql: string, options?: RunOptions): number | null;
  cancel(): void;
  /**
   * Whether the state being rendered is the completed answer to the run identified by `generation`, not a
   * failed, stale or later one. It reads the rendered snapshot, so it never contradicts what the component shows.
   */
  isCompletedFor(generation: number | null): boolean;
}

const IDLE = { kind: "idle" } as const satisfies QueryExecution;

/**
 * Owns a query session for the lifetime of the component. The factory runs inside the effect, so the
 * session StrictMode throws away is disposed and the one exposed is always alive. Never runs a query by
 * itself.
 *
 * - The session is created after the first render: a query to run on mount waits for `isReady`
 *   (`useEffect(() => { if (isReady) run(sql) }, [isReady])`), as `run` does nothing before.
 * - The factory is called once per mount. To build a session from other inputs (another client, another
 *   base URL), remount the component with a different `key`.
 */
export function useQuerySession<Resource, TStatus extends QueryStatus = QueryStatus>(
  factory: () => QuerySession<Resource, TStatus>,
): QuerySessionView<Resource, TStatus> {
  const factoryRef = useRef(factory);
  // A passive effect is enough: the only reader is the effect below, which runs after it.
  useEffect(() => {
    factoryRef.current = factory;
  });
  const [session, setSession] = useState<QuerySession<Resource, TStatus> | null>(null);

  useEffect(() => {
    const created = factoryRef.current();
    setSession(created);
    return () => {
      created.dispose();
      setSession((current) => (current === created ? null : current));
    };
  }, []);

  const subscribe = useCallback(
    (listener: () => void) => (session ? session.controller.subscribe(listener) : () => undefined),
    [session],
  );
  const getState = useCallback((): QueryExecution<TStatus> => session?.controller.getState() ?? IDLE, [session]);
  const state = useSyncExternalStore(subscribe, getState, getState);

  const run = useCallback(
    (sql: string, options?: RunOptions) => session?.controller.run(sql, options) ?? null,
    [session],
  );
  const cancel = useCallback(() => session?.controller.cancel(), [session]);
  const isCompletedFor = useCallback(
    (generation: number | null) => state.kind === "completed" && state.generation === generation,
    [state],
  );

  return { state, resource: session?.resource ?? null, isReady: session !== null, run, cancel, isCompletedFor };
}
