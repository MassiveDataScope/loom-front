import { ApiError } from "@massivedatascope/loom-front/core";
import { useSessionExpiry } from "@massivedatascope/loom-front/react";
import { SessionExpiry, WebPersonActivity } from "@massivedatascope/loom-front/session";
import type { SessionClock, SessionTime } from "@massivedatascope/loom-front/session";
import { SessionExpiryDialog } from "@massivedatascope/loom-front/ui";
import { client, session } from "./readme-session-example";

class ServerClock implements SessionClock {
  loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    return ServerClock.timeOrNone(async () => (await client.api.GET("/auth/session/time", { signal })).data);
  }

  extend(signal: AbortSignal): Promise<SessionTime | null> {
    return ServerClock.timeOrNone(async () => (await client.api.POST("/auth/session/extend", { signal })).data);
  }

  /** `null` when there is no session any more. Anything else that fails is thrown: it cannot be known. */
  private static async timeOrNone(call: () => Promise<SessionTime | undefined>): Promise<SessionTime | null> {
    try {
      return (await call()) ?? null;
    } catch (error) {
      if (error instanceof ApiError && (error.isSessionRefusal || error.code === "session_ended")) return null;
      throw error;
    }
  }
}

/** One per session object, built outside the render. */
const expiry = new SessionExpiry({ session, clock: new ServerClock(), activity: new WebPersonActivity() });

/** Keep it mounted; it shows nothing until the warning is due. */
export function ClosingWarning() {
  const { isWarning, secondsLeft, canExtend, isExtending } = useSessionExpiry(expiry);
  return (
    <SessionExpiryDialog
      isOpen={isWarning}
      secondsLeft={secondsLeft}
      canExtend={canExtend}
      isExtending={isExtending}
      onStay={() => expiry.extend()}
      onDismiss={() => expiry.dismiss()}
      onSignOut={() => void session.signOut()}
    />
  );
}
