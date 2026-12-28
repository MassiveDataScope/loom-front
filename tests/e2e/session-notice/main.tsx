import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import { ApiError, type SessionAccount } from "../../../src/core";
import { LoomClient } from "../../../src/http";
import { useSession, useSessionExpiry } from "../../../src/react";
import { CookieSessionGateway, Session, SessionExpiry, WebPersonActivity, WebSessionTabs } from "../../../src/session";
import type { SessionClock, SessionTime } from "../../../src/session";
import { SessionExpiryDialog } from "../../../src/ui";

interface Item {
  get: { parameters: { path?: never }; responses: { 200: { content: { "application/json": object } } } };
  post: {
    parameters: { path?: never };
    requestBody: { content: { "application/json": object } };
    responses: { 200: { content: { "application/json": object } } };
  };
}
type Paths = Record<"/session" | "/session/time" | "/session/extend" | "/logout", Item>;

/** The product's calls, counted while under way so that a test can wait for their answers. */
class ProductCalls implements SessionClock {
  pending = 0;
  private readonly client = new LoomClient<Paths>({ baseUrl: "/api" });

  loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    return this.counted(async () => (await this.client.api.GET("/session", { signal })).data as SessionAccount);
  }

  loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    return this.counted(async () => (await this.client.api.GET("/session/time", { signal })).data as SessionTime);
  }

  extend(signal: AbortSignal): Promise<SessionTime | null> {
    return this.counted(
      async () => (await this.client.api.POST("/session/extend", { body: {}, signal })).data as SessionTime,
    );
  }

  async signOut(): Promise<void> {
    await this.client.api.POST("/logout", { body: {} });
  }

  private async counted<T>(call: () => Promise<T>): Promise<T | null> {
    this.pending++;
    try {
      return await call();
    } catch (error) {
      if (error instanceof ApiError && error.isSessionRefusal) return null;
      throw error;
    } finally {
      this.pending--;
    }
  }
}

const calls = new ProductCalls();
const gateway = new CookieSessionGateway({
  loadAccount: (signal) => calls.loadAccount(signal),
  signOut: () => calls.signOut(),
});
const session = new Session({ gateway, tabs: new WebSessionTabs({ name: "notice" }) });
const expiry = new SessionExpiry({ session, clock: calls, activity: new WebPersonActivity() });

function Product() {
  const { state, endReason } = useSession(session);
  const warning = useSessionExpiry(expiry);
  return (
    <main>
      <h1>Notes</h1>
      <p>
        Session: <output id="session">{state === "ended" ? `${state} ${endReason}` : state}</output>
      </p>
      <textarea aria-label="Notes" rows={4} />
      <SessionExpiryDialog
        isOpen={warning.isWarning}
        secondsLeft={warning.secondsLeft}
        canExtend={warning.canExtend}
        isExtending={warning.isExtending}
        onStay={() => expiry.extend()}
        onDismiss={() => expiry.dismiss()}
        onSignOut={() => void session.signOut()}
      />
    </main>
  );
}

Object.assign(window, { calls });
createRoot(document.getElementById("root")!).render(<Product />);
void session.start();
