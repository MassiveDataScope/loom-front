import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { FormsDemo } from "../../../playground/FormsDemo";
import { Violation } from "../../../src/core";
import { Button, FileField, Form, NumberField, TextAreaField } from "../../../src/ui";
import "../../../src/ui/tokens.css";

const REFUSABLE = ["memo", "load", "manifest"] as const;

/** One field at a time is refused, to see that the focus reaches each kind of control. */
function OneRefusal() {
  const [violations, setViolations] = useState<readonly Violation[]>();
  return (
    <Form aria-label="One refusal" violations={violations} onSubmit={() => undefined}>
      <TextAreaField name="memo" label="Memo" />
      <NumberField name="load" label="Load" unit="t" />
      <FileField name="manifest" label="Manifest" />
      {REFUSABLE.map((field) => (
        <Button key={field} onClick={() => setViolations([new Violation(field, "Refused")])}>
          Refuse {field}
        </Button>
      ))}
    </Form>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Form lab</h1>
      <FormsDemo />
      <OneRefusal />
    </main>
  </StrictMode>,
);
