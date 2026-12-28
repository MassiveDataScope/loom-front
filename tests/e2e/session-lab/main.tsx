import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import { ApiError, SignInFailure } from "../../../src/core";
import { AccessDenied, AccountMenu, Button, Panel, SessionExpiryDialog, SignInError } from "../../../src/ui";
import styles from "./lab.module.css";

const LONG_NAME = "María de los Ángeles Fernández-Villaverde y Ruiz de la Prada";
const ROLE_NAMES = { analyst: "Analyst", editor: "Data editor", admin: "Workspace administrator" };

const FAILURES = {
  Rejected: new ApiError({ status: 401, code: "bad_password", message: "Wrong password" }),
  "Too many attempts": new ApiError({ status: 429, code: "locked", message: "Locked", retryAfterSeconds: 300 }),
  Unavailable: new ApiError({ status: 503, code: "down", message: "Database down" }),
  Offline: ApiError.fromNetworkFailure(new TypeError("offline")),
};

const WARNINGS = {
  "Five minutes left": { secondsLeft: 300, canExtend: true, isExtending: false },
  "45 seconds left": { secondsLeft: 45, canExtend: true, isExtending: false },
  "Extending now": { secondsLeft: 240, canExtend: true, isExtending: true },
  "Maximum length": { secondsLeft: 280, canExtend: false, isExtending: false },
};

function Header() {
  const [signOuts, setSignOuts] = useState(0);
  return (
    <header className={styles.header}>
      <p className={styles.product}>Workspace</p>
      <AccountMenu
        account={{ id: "u1", name: LONG_NAME, roles: ["admin", "analyst", "editor", "auditor"] }}
        roleNames={ROLE_NAMES}
        isSigningOut={signOuts > 0}
        onSignOut={() => setSignOuts(signOuts + 1)}
      />
    </header>
  );
}

function Accounts() {
  return (
    <Panel title="Account">
      <div className={styles.row}>
        <AccountMenu
          account={{ id: "u2", name: "Ana Ruiz", roles: ["analyst"] }}
          roleNames={ROLE_NAMES}
          onSignOut={() => undefined}
        />
        <AccountMenu account={{ id: "u3", name: "Lee Park", roles: [] }} onSignOut={() => undefined} />
      </div>
    </Panel>
  );
}

function SignIn() {
  const [failure, setFailure] = useState<SignInFailure | null>(null);
  return (
    <Panel title="Sign in">
      <form className={styles.stack} onSubmit={(event) => event.preventDefault()}>
        <SignInError failure={failure} />
        <input className={styles.field} aria-label="Email" name="email" type="email" autoComplete="username" />
        <div className={styles.row}>
          {Object.entries(FAILURES).map(([name, error]) => (
            <Button key={name} onClick={() => setFailure(SignInFailure.from(error))}>
              {name}
            </Button>
          ))}
        </div>
      </form>
    </Panel>
  );
}

function EveryFailure() {
  return (
    <Panel title="Every sign-in failure">
      <div className={styles.stack}>
        {Object.entries(FAILURES).map(([name, error]) => (
          <SignInError key={name} failure={SignInFailure.from(error)} />
        ))}
      </div>
    </Panel>
  );
}

function Refusals() {
  return (
    <>
      <Panel title="Refused, explained">
        <AccessDenied
          error={
            new ApiError({
              status: 403,
              code: "forbidden",
              message: "no",
              reason: "not_owner",
              missing: ["orders:write"],
              traceId: "4f1c9a2e7b0d4c6f8a1e5d3b9c7f2a10",
            })
          }
          reasons={{
            not_owner: "Only the owner of this report can change it.",
            "orders:write": "Editing orders is off for you.",
          }}
          contact={<a href="#contact">Ask the data team for access</a>}
          onBack={() => undefined}
        />
      </Panel>
      <Panel title="Refused, nothing said">
        <AccessDenied error={new ApiError({ status: 403, code: "forbidden", message: "no" })} headingLevel={3} />
      </Panel>
    </>
  );
}

function Expiry() {
  const [shown, setShown] = useState<keyof typeof WARNINGS>("Five minutes left");
  const [isOpen, setOpen] = useState(false);
  const [outcome, setOutcome] = useState("Nothing yet");
  const warn = (name: keyof typeof WARNINGS) => {
    setShown(name);
    setOpen(true);
  };
  const end = (what: string) => {
    setOutcome(what);
    setOpen(false);
  };
  return (
    <Panel title="Session about to close">
      <div className={styles.stack}>
        <textarea
          className={styles.field}
          aria-label="Notes"
          name="notes"
          rows={3}
          defaultValue="A half written note"
          onKeyDown={(event) => event.key === "F2" && warn("Five minutes left")}
        />
        <div className={styles.row}>
          {(Object.keys(WARNINGS) as (keyof typeof WARNINGS)[]).map((name) => (
            <Button key={name} onClick={() => warn(name)}>
              {name}
            </Button>
          ))}
        </div>
        <p className={styles.note}>Outcome: {outcome}</p>
      </div>
      <SessionExpiryDialog
        isOpen={isOpen}
        {...WARNINGS[shown]}
        onStay={() => end("Stayed")}
        onSignOut={() => end("Signed out")}
        onDismiss={() => end("Dismissed")}
      />
    </Panel>
  );
}

createRoot(document.getElementById("root")!).render(
  <>
    <Header />
    <main className={styles.page}>
      <SignIn />
      <EveryFailure />
      <Refusals />
      <Accounts />
      <Expiry />
    </main>
  </>,
);
