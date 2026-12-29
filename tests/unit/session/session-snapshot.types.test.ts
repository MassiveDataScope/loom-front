import { describe, expectTypeOf, it } from "vitest";
import type { SessionAccount } from "../../../src/core";
import type { SessionSnapshot } from "../../../src/session";

type In<State extends SessionSnapshot["state"]> = Extract<SessionSnapshot, { state: State }>;
interface NotOver {
  readonly endReason: "none";
  readonly signOutState: "none";
}

describe("SessionSnapshot, by its state", () => {
  it("always has who is signed in while open, perhaps while renewing, and never otherwise", () => {
    expectTypeOf<In<"open">["account"]>().toEqualTypeOf<SessionAccount>();
    expectTypeOf<In<"renewing">["account"]>().toEqualTypeOf<SessionAccount | null>();
    expectTypeOf<In<"checking" | "ended">["account"]>().toEqualTypeOf<null>();
  });

  it("has no end until it is over", () => {
    expectTypeOf<In<"checking" | "open" | "renewing">["endReason"]>().toEqualTypeOf<"none">();
    expectTypeOf<In<"checking" | "open" | "renewing">["signOutState"]>().toEqualTypeOf<"none">();
  });

  it("cannot be written in a state that never happens", () => {
    type OpenForNobody = { readonly state: "open"; readonly account: null } & NotOver;
    type CheckingSomebody = { readonly state: "checking"; readonly account: SessionAccount } & NotOver;
    type EndedWithSomebody = { readonly state: "ended"; readonly account: SessionAccount } & NotOver;
    interface ExpiredAndSignedOut {
      readonly state: "ended";
      readonly account: null;
      readonly endReason: "expired";
      readonly signOutState: "confirmed";
    }
    expectTypeOf<OpenForNobody>().not.toExtend<SessionSnapshot>();
    expectTypeOf<CheckingSomebody>().not.toExtend<SessionSnapshot>();
    expectTypeOf<EndedWithSomebody>().not.toExtend<SessionSnapshot>();
    expectTypeOf<ExpiredAndSignedOut>().not.toExtend<SessionSnapshot>();
  });

  it("may be signed out with nothing asked here, when another tab did it", () => {
    interface SignedOutElsewhere {
      readonly state: "ended";
      readonly account: null;
      readonly endReason: "signed_out";
      readonly signOutState: "none";
    }
    expectTypeOf<SignedOutElsewhere>().toExtend<SessionSnapshot>();
  });
});
