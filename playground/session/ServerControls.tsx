import { useEffect, useSyncExternalStore } from "react";
import { useSession } from "../../src/react";
import { Button } from "../../src/ui";
import { DemoProduct } from "./DemoProduct";
import { DEMO_EMAIL, type ServerSnapshot } from "./SimulatedServer";
import styles from "./SessionDemo.module.css";

/** A sign-in that the server refuses, each for its own cause. */
const FAILING_SIGN_INS = [
  { label: "Wrong password", email: DEMO_EMAIL },
  { label: "Unknown account", email: "nobody@example.com" },
  { label: "Locked account", email: "locked@example.com" },
  { label: "Too many attempts", email: "busy@example.com" },
  { label: "Service unavailable", email: "down@example.com" },
];

/** What happens to the product from outside it, and what the server received. */
export function ServerControls({ product }: { readonly product: DemoProduct }) {
  const { account } = useSession(product.session);
  const server = useSyncExternalStore(product.server.subscribe, product.server.getSnapshot);
  const isSignedIn = account !== null;
  const isCookie = product.mode === "Cookie";

  useEffect(() => {
    const timer = setInterval(() => product.server.tick(), 1000);
    return () => clearInterval(timer);
  }, [product]);

  return (
    <div className={styles.server} role="group" aria-label="Simulated server, not part of the product">
      <h3 className={styles.title}>Simulated server</h3>
      <p className={styles.quiet}>Not part of the product: it does what a person cannot do from its screens.</p>

      {isSignedIn ? (
        <>
          <h4 className={styles.group}>Credential and permissions</h4>
          <div className={styles.controls}>
            <Button onClick={() => product.expireCredential()}>Expire the credential</Button>
            <Button disabled={isCookie} onClick={() => product.refuseRenewal()}>
              Refuse the renewal
            </Button>
            <Button onClick={() => product.removeSavePermission()}>Remove the permission to save</Button>
          </div>
          {isCookie ? (
            <p className={styles.quiet}>With a cookie there is nothing to renew: expiring it ends the session.</p>
          ) : null}
          <h4 className={styles.group}>Elsewhere</h4>
          <div className={styles.controls}>
            <Button onClick={() => product.signInElsewhere()}>Another person signs in in another tab</Button>
            <Button onClick={() => product.signOutWhileServerFails()}>Sign out while the server fails</Button>
          </div>
          {isCookie ? null : (
            <p className={styles.quiet}>
              This provider ends the earlier session, so its token stops working at once. Where it does not, a tab goes
              on as the same person until its token expires.
            </p>
          )}
          <h4 className={styles.group}>Closing warning</h4>
          <div className={styles.controls}>
            <Button onClick={() => product.shortenIdleTime()}>Warn in 10 s: inactivity</Button>
            <Button onClick={() => product.shortenMaximumLength()}>Warn in 10 s: maximum length</Button>
          </div>
          <p className={styles.quiet}>
            By inactivity, leave the mouse and keyboard still: any key or pointer on this page counts as activity.
          </p>
          <TimeLeft time={server.time} />
        </>
      ) : (
        <>
          <h4 className={styles.group}>Try a sign-in that fails</h4>
          <div className={styles.controls}>
            {FAILING_SIGN_INS.map(({ label, email }) => (
              <Button key={label} onClick={() => void product.signIn(email, "not-the-password")}>
                {label}
              </Button>
            ))}
          </div>
          <p className={styles.quiet}>Sign in to reach the other controls.</p>
        </>
      )}

      <Requests server={server} onReset={() => product.server.resetCount()} />
    </div>
  );
}

function TimeLeft({ time }: { readonly time: ServerSnapshot["time"] }) {
  if (!time) return null;
  const duration = (seconds: number) =>
    seconds < 60
      ? `${seconds} s`
      : seconds < 3600
        ? `${Math.floor(seconds / 60)} min ${seconds % 60} s`
        : `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`;
  return (
    <p className={styles.time}>
      Closes in {duration(time.idleSeconds)} without use, and in {duration(time.maxSeconds)} at the latest.
    </p>
  );
}

function Requests({ server, onReset }: { readonly server: ServerSnapshot; onReset(): void }) {
  return (
    <div className={styles.requests}>
      <div className={styles.total}>
        <h4 className={styles.group}>
          Requests received: <span data-testid="request-count">{server.count}</span>
        </h4>
        <Button onClick={onReset}>Reset the count</Button>
      </div>
      <ol className={styles.log} reversed start={server.count}>
        {server.recent.map((request) => (
          <li key={request.number}>
            <code>
              {request.method} {request.path}
            </code>
            <span data-refused={request.status >= 400 || undefined}>
              {request.status} {request.code}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
