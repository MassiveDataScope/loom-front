import { useState } from "react";
import { ApiError, Violation } from "../src/core";
import { Button, ErrorBoundary, ErrorNotice, Panel } from "../src/ui";
import styles from "./playground.module.css";

const REJECTED = new ApiError({
  status: 422,
  code: "rule_violations",
  message: "The request is not valid.",
  traceId: "7f3c2a9e-trace",
  violations: [new Violation("sql", "Only read queries are allowed")],
});
const BUSY = new ApiError({ status: 503, code: "capacity", message: "Two queries are already running." });
const BROKEN = new ApiError({ status: 500, code: "http_500", message: "Not shown", traceId: "b07c41-trace" });

/** A piece that fails to draw when asked, to see what its `ErrorBoundary` shows. */
function Breakable() {
  const [isBroken, setIsBroken] = useState(false);
  if (isBroken) throw BROKEN;
  return <Button onClick={() => setIsBroken(true)}>Break this panel</Button>;
}

/** An error the server answered, and a piece of the screen that fails to draw. */
export function ErrorsDemo() {
  return (
    <>
      <Panel title="Errors">
        <div className={styles.stack}>
          <ErrorNotice title="Query rejected" error={REJECTED} />
          <ErrorNotice error={BUSY} onRetry={() => undefined} />
        </div>
      </Panel>

      <Panel title="Error boundary">
        <ErrorBoundary>
          <Breakable />
        </ErrorBoundary>
      </Panel>
    </>
  );
}
