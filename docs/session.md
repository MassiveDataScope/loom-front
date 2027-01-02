# Session

Use this to look after a person who has signed in. Import `Session`, `CookieSessionGateway`, `TokenSessionGateway` and `SessionExpiry` from `@massivedatascope/loom-front/session`; `useSession` and `useSessionExpiry` from `@massivedatascope/loom-front/react`; and `SignInError`, `AccountMenu`, `AccessDenied` and `SessionExpiryDialog` from `@massivedatascope/loom-front/ui`.

See it in the playground: run `npm run playground` and open `#session`.

- [Signing in](#signing-in)
- [Known limits](#known-limits)
- [Expiry warning and activity](#expiry-warning-and-activity)

`Session` looks after a person who has signed in, over a cookie the server keeps (recommended) or over a bearer
token. It renews once for everyone who was refused, ends the session here and in the other tabs, and cancels what
belonged to it.

It has no sign-in form of its own, knows no identity provider and stores nothing. The product names every route,
signs people in and then calls `session.start()`.

With a cookie:

<!-- readme-session-example:start -->

```tsx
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
```

<!-- readme-session-example:end -->

With a token, only the gateway and the client change. Sign-in is the provider's, so there is no password form, and
there is no CSRF source:

<!-- readme-session-token-example:start -->

```ts
import { LoomClient } from "@massivedatascope/loom-front/http";
import { Session, TokenSessionGateway, WebSessionTabs } from "@massivedatascope/loom-front/session";
import { identityProvider } from "./identity-provider";
import type { paths } from "./schema";

const plain = new LoomClient<paths>({ baseUrl: "/api/v1" });

const gateway: TokenSessionGateway = new TokenSessionGateway({
  requestToken: (signal) => identityProvider.accessToken(signal),
  loadAccount: async (token, signal) => {
    const headers = { Authorization: `Bearer ${token}` };
    return (await plain.api.GET("/auth/session", { headers, signal })).data ?? null;
  },
  signOut: (token) => identityProvider.signOut(token),
});
export const session = new Session({ gateway, tabs: new WebSessionTabs({ name: "orders" }) });
export const client = new LoomClient<paths>({ baseUrl: "/api/v1", session, tokenSource: gateway });
```

<!-- readme-session-token-example:end -->

`identityProvider` stands for your OIDC library. Both blocks are files in `tests/docs`, which run with the tests.

How the pieces connect:

- **`LoomClient`**, with `session`. A 401 renews once. `GET` and `HEAD` are then repeated; a command only if the
  refusal says `invalid_token`, or was a 403 `csrf_rejected`. A request never crosses from one session to another,
  and a command never follows a redirect. A call cut by the end of the session fails with `session_ended`; a command
  that may have been applied under another person's cookie fails with `unconfirmed`. Signing in, reading the account
  and signing out use a client without `session`.
- **`EventChannel`**, with `signal: session.signal` and one channel per session. When the signal aborts, the channel
  fails for good.
- **Screens**: `useSession(session)`. `ui` has `SignInError`, `AccountMenu`
  and, for a 403, `AccessDenied`. In jsdom, which has no `popover` API, a test that opens `AccountMenu` has to stub
  `togglePopover` and `ResizeObserver`, as for [the other popovers](popovers.md).
- **Coming back to a page**: `ReturnPath.from(url)` accepts only addresses of your own origin.
- **Signing out**: `signOut()` never rejects and closes the screen at once. If your server answers with the
  provider's sign-out address, keep it in your `signOut` call and go there once `signOutState` is `confirmed`.
- **A step-up refusal** (RFC 9470) is not renewed: `ApiError.challenge` says what the server asks for.

## Signing in

`SignInFailure.from(error)` keeps only what a person may be told: `rejected`, `too_many_attempts` (with the wait),
`unavailable` or `offline`. It drops the message, code, detail and cause, and `SignInError` shows it.

The front cannot hide what the server reveals. For an unknown account, a wrong password and a locked account, the
server must answer with the same status and body, in comparable time. Its attempt limit must not depend on whether
the account exists.

With a provider such as Google there is no form: the button is a link to your server's sign-in route, with the page to
come back to. When it fails, your server sends the person back with `rejected` or `unavailable` in the address, and
`SignInFailure.fromRedirect(value)` turns it into what `SignInError` shows. Any other text reads as `rejected`, and no
text as no failure.

The package carries no provider's logo. `playground/session` has a Google button ready to copy, with Google's own mark:
`GoogleSignIn.tsx`, `GoogleSignIn.module.css` and `google-g.svg`. Google
[sets rules](https://developers.google.com/identity/branding-guidelines) for its colours and its mark.

## Known limits

- With a token, a tab goes on as the same person until its token expires, even if another tab has signed in someone
  else.
- Signing out in one tab, or a session that expires there, ends the session in every tab of the product. With a token
  that includes a tab where someone else had signed in: it has to sign in again.
- Any script of the same origin can sign every tab out, through the `BroadcastChannel` the tabs share.
- Without `BroadcastChannel` or Web Locks, each tab goes on alone and finds out on its next request.
- `signOutState: "unconfirmed"` means the screen is closed but the server has not confirmed: the session may still be
  open there, and reloading may show it again. Say so and offer to call `signOut()` again. If the cookie is now
  another person's, this tab cannot end its own session on the server, and never ends theirs.
- A change of name or roles is seen on `session.refreshAccount()`.

## Expiry warning and activity

`SessionExpiry` keeps a session that is in use from closing for inactivity, and warns before one closes. The server's
count of the time is the only truth: it never ends a session on the browser's word. With the `session` and `client`
of the cookie example:

<!-- readme-session-expiry-example:start -->

```tsx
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
```

<!-- readme-session-expiry-example:end -->

The server needs two calls. Both answer `{ idleSeconds, maxSeconds }`, the seconds left before closing for inactivity
and before the maximum length, and 401 when there is no session:

- one that reads the time and extends nothing;
- one that says the person is there: the idle time starts over and the maximum does not move. It changes state, so
  with a cookie it requires the CSRF value.

**What counts as activity**: keys, pointer, wheel and touch, made by the person. Not scrolling, which a live table
does by itself, and not an automatic refresh. All that is known is that there was some: not which key or where.

**How often it asks**, with the defaults (warn 5 minutes before, extend at most every 5 minutes):

- one reading when the session opens;
- while the person works, at most one extension every 5 minutes;
- one reading before warning, as another tab may have extended it, one in the last minute and one at zero;
- on coming back to the page, one reading if the server has not confirmed the session for 5 minutes.

It never asks on a period, nor while the page is hidden.

When the maximum length is what runs out, `canExtend` is `false` and the dialog asks to save and sign in again.

Known limits:

- Ordinary requests do not count as confirming the session: only the two calls above and a renewal do.
- A second visible window may go on warning after another one extended, until it gets the focus or reaches the last
  minute.
- Closing the page before an interval ends loses its last activity, and a failed extension is not sent again.
- A screen reader reading in browse mode may send the page no events, so its user can be warned while reading.
- With an idle time no longer than the warning, the warning shows almost at once.
- Build it outside the render and call `dispose()` when its session object goes away: built in an effect or in state,
  StrictMode disposes or duplicates it.

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`SignInError`, `DEFAULT_SIGN_IN_ERROR_LABELS`:

<!-- DEFAULT_SIGN_IN_ERROR_LABELS:start -->

| Key                  | Default                                                               |
| -------------------- | --------------------------------------------------------------------- |
| `rejected`           | `We could not sign you in. Check your details and try again.`         |
| `tooManyAttempts(3)` | `Too many attempts. Wait 3 minutes and try again.`                    |
| `unavailable`        | `Signing in is not available right now. Try again in a moment.`       |
| `offline`            | `We could not reach the server. Check your connection and try again.` |

<!-- DEFAULT_SIGN_IN_ERROR_LABELS:end -->

`AccessDenied`, `DEFAULT_ACCESS_DENIED_LABELS`:

<!-- DEFAULT_ACCESS_DENIED_LABELS:start -->

| Key         | Default                                                             |
| ----------- | ------------------------------------------------------------------- |
| `title`     | `You do not have permission`                                        |
| `message`   | `Your account does not allow this. If you need it, ask for access.` |
| `reference` | `Reference for support`                                             |
| `back`      | `Go back`                                                           |

<!-- DEFAULT_ACCESS_DENIED_LABELS:end -->

`AccountMenu`, `DEFAULT_ACCOUNT_MENU_LABELS`:

<!-- DEFAULT_ACCOUNT_MENU_LABELS:start -->

| Key            | Default        |
| -------------- | -------------- |
| `account`      | `Account`      |
| `roles`        | `Roles`        |
| `moreRoles(3)` | `+3`           |
| `signOut`      | `Sign out`     |
| `signingOut`   | `Signing out…` |

<!-- DEFAULT_ACCOUNT_MENU_LABELS:end -->

`SessionExpiryDialog`, `DEFAULT_SESSION_EXPIRY_LABELS`:

<!-- DEFAULT_SESSION_EXPIRY_LABELS:start -->

| Key                 | Default                                                                  |
| ------------------- | ------------------------------------------------------------------------ |
| `title`             | `Your session is about to close`                                         |
| `extendable`        | `Stay signed in to carry on where you are.`                              |
| `ending`            | `It has reached its maximum length. Save your work, then sign in again.` |
| `minutes(3)`        | `3 minutes`                                                              |
| `seconds(3)`        | `3 seconds`                                                              |
| `timeLeft("2 min")` | `Time left: 2 min.`                                                      |
| `closingNow`        | `It is closing now.`                                                     |
| `stay`              | `Stay signed in`                                                         |
| `extending`         | `Staying signed in…`                                                     |
| `dismiss`           | `Go back and save`                                                       |
| `signOut`           | `Sign out`                                                               |

<!-- DEFAULT_SESSION_EXPIRY_LABELS:end -->
