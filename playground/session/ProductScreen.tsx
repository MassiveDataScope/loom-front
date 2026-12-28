import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type MouseEvent } from "react";
import { useSession, useSessionExpiry } from "../../src/react";
import type { SessionExpiry, SessionSnapshot } from "../../src/session";
import { AccessDenied, AccountMenu, Button, ErrorNotice, SessionExpiryDialog, SignInError } from "../../src/ui";
import { DemoProduct, type CommandReport, type DemoSnapshot } from "./DemoProduct";
import { GoogleSignIn } from "./GoogleSignIn";
import { DEMO_EMAIL, DEMO_PASSWORD, GOOGLE_CHOICES, SAVE_PERMISSION } from "./SimulatedServer";
import styles from "./SessionDemo.module.css";

const ROLE_NAMES = { analyst: "Analyst", "orders-editor": "Order editor", viewer: "Viewer" };
const REASONS = { [SAVE_PERMISSION]: "Saving orders needs the order editor role." };

/** What a person of the product sees. */
export function ProductScreen({ product }: { readonly product: DemoProduct }) {
  const session = useSession(product.session);
  const demo = useSyncExternalStore(product.subscribe, product.getSnapshot);
  const { account } = session;

  return (
    <div className={styles.product} role="group" aria-label="The product">
      <div className={styles.appBar}>
        <span className={styles.appName}>Orders</span>
        {account ? <AccountMenu account={account} roleNames={ROLE_NAMES} onSignOut={() => product.signOut()} /> : null}
      </div>
      <div className={styles.screen}>
        {account ? (
          <Orders key={account.id} product={product} demo={demo} />
        ) : demo.isAtGoogle ? (
          <SimulatedGoogle product={product} />
        ) : (
          <SignIn product={product} demo={demo} session={session} />
        )}
      </div>
      {demo.expiry ? <ClosingWarning product={product} expiry={demo.expiry} /> : null}
    </div>
  );
}

interface SignInProps {
  readonly product: DemoProduct;
  readonly demo: DemoSnapshot;
  readonly session: SessionSnapshot;
}

/** Stands where the browser would have left for Google. */
function SimulatedGoogle({ product }: { readonly product: DemoProduct }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <>
      <h3 ref={title} tabIndex={-1} className={styles.title}>
        Google (simulated)
      </h3>
      <p className={styles.quiet}>
        In a product the page leaves for Google here, and neither the page nor its server sees the password.
      </p>
      <div className={styles.controls}>
        {GOOGLE_CHOICES.map((choice) => (
          <Button key={choice} onClick={() => void product.comeBackFromGoogle(choice)}>
            {choice}
          </Button>
        ))}
      </div>
    </>
  );
}

function SignIn({ product, demo, session }: Readonly<SignInProps>) {
  const { state, endReason, signOutState } = session;
  const google = useRef<HTMLAnchorElement>(null);
  const { signInFailure } = demo;
  // Back from Google with a failure, nothing has the focus.
  useEffect(() => {
    if (signInFailure && document.activeElement === document.body) google.current?.focus();
  }, [signInFailure]);
  if (state === "checking" && !demo.signInFailure) return <p className={styles.quiet}>Checking who is signed in…</p>;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void product.signIn(String(data.get("email")), String(data.get("password")));
  };

  const leave = (event: MouseEvent) => {
    event.preventDefault();
    product.goToGoogle();
  };

  return (
    <>
      <h3 className={styles.title}>{product.mode === "Cookie" ? "Sign in" : "Your identity provider (simulated)"}</h3>
      {endReason === "expired" ? <p className={styles.ending}>Your session has expired. Sign in again.</p> : null}
      {endReason === "signed_out" && signOutState !== "unconfirmed" ? (
        <p className={styles.ending}>You have signed out.</p>
      ) : null}
      {signOutState === "unconfirmed" ? (
        <div role="alert" className={styles.unconfirmed}>
          <p>
            The server has not confirmed that you signed out. Your session is still open there, and reloading would sign
            you in again.
          </p>
          <Button onClick={() => product.signOut()}>Try again</Button>
        </div>
      ) : null}
      <GoogleSignIn ref={google} href="/auth/login?return_to=%2F" onClick={leave} />
      <p className={styles.quiet}>Or with your email:</p>
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>
          Email
          <input name="email" type="email" autoComplete="username" spellCheck={false} />
        </label>
        <label className={styles.field}>
          Password
          <input name="password" type="password" autoComplete="current-password" />
        </label>
        <SignInError failure={demo.signInFailure} />
        <Button type="submit" variant="primary">
          Sign in
        </Button>
      </form>
      <p className={styles.quiet}>
        It works with <code translate="no">{DEMO_EMAIL}</code> and the password{" "}
        <code translate="no">{DEMO_PASSWORD}</code>.
      </p>
    </>
  );
}

function Orders({ product, demo }: { readonly product: DemoProduct; readonly demo: DemoSnapshot }) {
  const [note, setNote] = useState("");
  const { orders, problem, report } = demo;

  if (problem?.status === 403) {
    return (
      <AccessDenied
        error={problem}
        reasons={REASONS}
        headingLevel={3}
        contact="Ask the team that manages orders."
        onBack={() => product.goBack()}
      />
    );
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    void product.save(note);
  };

  return (
    <>
      <table className={styles.orders}>
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Customer</th>
            <th scope="col" className={styles.amount}>
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>{order.id}</td>
              <td>
                {order.customer}
                {order.note ? <span className={styles.orderNote}>{order.note}</span> : null}
              </td>
              <td className={styles.amount}>{order.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className={styles.commands} onSubmit={save}>
        <label className={styles.field}>
          Note
          <input name="note" autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <Button type="submit" variant="primary">
          Save
        </Button>
        <Button onClick={() => void product.refresh()}>Refresh</Button>
      </form>
      {problem ? <ErrorNotice error={problem} onRetry={() => void product.refresh()} /> : null}
      <LastCommand report={report} />
    </>
  );
}

/** What the latest command sent, and whether it had to be sent again. */
function LastCommand({ report }: { readonly report: CommandReport | null }) {
  const statuses = report?.attempts.map((attempt) => attempt.status) ?? [];
  const times = statuses.length === 1 ? "once" : statuses.length === 2 ? "twice" : `${statuses.length} times`;

  return (
    <p className={styles.lastCommand} role="status" data-testid="last-command">
      {report ? (
        <>
          <code>{report.command}</code>
          {report.note ? ` with the note “${report.note}”.` : "."}{" "}
          {statuses.length ? `Sent ${times}: ${statuses.join(", then ")}.` : "Not sent."}
        </>
      ) : null}
    </p>
  );
}

function ClosingWarning({ product, expiry }: { readonly product: DemoProduct; readonly expiry: SessionExpiry }) {
  const warning = useSessionExpiry(expiry);
  return (
    <SessionExpiryDialog
      isOpen={warning.isWarning}
      secondsLeft={warning.secondsLeft}
      canExtend={warning.canExtend}
      isExtending={warning.isExtending}
      onStay={() => expiry.extend()}
      onDismiss={() => expiry.dismiss()}
      onSignOut={() => product.signOut()}
    />
  );
}
