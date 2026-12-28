import { useEffect, useState, type FormEvent } from "react";
import { SignInFailure } from "@massivedatascope/loom-front/core";
import { CookieCsrfTokenSource, LoomClient } from "@massivedatascope/loom-front/http";
import { EventChannel } from "@massivedatascope/loom-front/live";
import { useSession } from "@massivedatascope/loom-front/react";
import { CookieSessionGateway, Session, WebSessionTabs } from "@massivedatascope/loom-front/session";
import { AccountMenu, Button, SignInError } from "@massivedatascope/loom-front/ui";
import type { paths } from "./schema";

/** Without `session`: signing in, reading the account and signing out go through it. */
const plain = new LoomClient<paths>({ baseUrl: "/api/v1" });

const gateway = new CookieSessionGateway(
  {
    loadAccount: async (signal) => (await plain.api.GET("/auth/session", { signal })).data ?? null,
    signOut: async (csrfToken) => {
      const headers: Record<string, string> = csrfToken ? { "X-CSRF-Token": csrfToken } : {};
      await plain.api.POST("/auth/logout", { headers });
    },
  },
  new CookieCsrfTokenSource(),
);
export const session = new Session({ gateway, tabs: new WebSessionTabs({ name: "orders" }) });
/** For everything else. Its CSRF source is the gateway, not the cookie. */
export const client = new LoomClient<paths>({ baseUrl: "/api/v1", session, csrf: { source: gateway } });

export function App() {
  const { state, account, signOutState } = useSession(session);
  const [failure, setFailure] = useState<SignInFailure | null>(null);

  useEffect(() => {
    session.start().catch((error: unknown) => setFailure(SignInFailure.from(error)));
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget)) as { email: string; password: string };
    try {
      await plain.api.POST("/auth/password", { body });
      await session.start();
      setFailure(null);
    } catch (error) {
      setFailure(SignInFailure.from(error));
    }
  }

  if (account) {
    return (
      <>
        <AccountMenu account={account} onSignOut={() => void session.signOut()} />
        <Readings key={account.id} />
      </>
    );
  }
  if (state === "checking" && !failure) return null;
  return (
    <form onSubmit={signIn}>
      {signOutState === "unconfirmed" ? (
        <p role="alert">
          The server has not confirmed that you signed out.{" "}
          <Button onClick={() => void session.signOut()}>Try again</Button>
        </p>
      ) : null}
      <label>
        Email <input name="email" type="email" autoComplete="username" />
      </label>
      <label>
        Password <input name="password" type="password" autoComplete="current-password" />
      </label>
      <Button type="submit">Sign in</Button>
      <SignInError failure={failure} />
    </form>
  );
}

/** Mounted only while a session is open, so each session has its own channel. */
function Readings() {
  const [latest, setLatest] = useState("");

  useEffect(() => {
    const channel = new EventChannel({
      open: async (init) => (await client.api.GET("/readings/events", { ...init, parseAs: "stream" })).response,
      signal: session.signal,
    });
    channel.onEvent((event) => setLatest(event.data));
    channel.connect();
    return () => channel.close();
  }, []);

  return <p>Latest reading: {latest}</p>;
}
