import { describe, expectTypeOf, it } from "vitest";
import type { ApiError } from "../../../src/core";
import type { ChannelSnapshot } from "../../../src/live";

type In<State extends ChannelSnapshot["state"]> = Extract<ChannelSnapshot, { state: State }>;
type Quiet = "idle" | "connecting" | "open" | "closed";

describe("ChannelSnapshot, by its state", () => {
  it("knows when it tries again, and why, only while retrying", () => {
    expectTypeOf<In<"retrying">["retryAt"]>().toEqualTypeOf<number>();
    expectTypeOf<In<"retrying">["error"]>().toEqualTypeOf<ApiError>();
    expectTypeOf<ChannelSnapshot & { state: Quiet | "failed" }>().toExtend<{ readonly retryAt: null }>();
  });

  it("can be told apart by each state", () => {
    expectTypeOf<{ [State in ChannelSnapshot["state"]]: In<State>["state"] }>().toEqualTypeOf<{
      [State in ChannelSnapshot["state"]]: State;
    }>();
  });

  it("has an error once failed, and none in the states where nothing went wrong", () => {
    expectTypeOf<In<"failed">["error"]>().toEqualTypeOf<ApiError>();
    expectTypeOf<ChannelSnapshot & { state: Quiet }>().toExtend<{ readonly error: null }>();
  });

  it("cannot be written in a state that never happens", () => {
    interface Progress {
      readonly lastEventId: string | null;
      readonly mayHaveGap: boolean;
    }
    type OpenWithError = Progress & { readonly state: "open"; readonly retryAt: null; readonly error: ApiError };
    type IdleRetrying = Progress & { readonly state: "idle"; readonly retryAt: number; readonly error: null };
    type FailedForNothing = Progress & { readonly state: "failed"; readonly retryAt: null; readonly error: null };
    expectTypeOf<OpenWithError>().not.toExtend<ChannelSnapshot>();
    expectTypeOf<IdleRetrying>().not.toExtend<ChannelSnapshot>();
    expectTypeOf<FailedForNothing>().not.toExtend<ChannelSnapshot>();
  });
});
