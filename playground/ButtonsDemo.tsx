import { useState } from "react";
import { BUTTON_VARIANTS, Button, ButtonLink, Panel, type ButtonVariant } from "../src/ui";
import styles from "./playground.module.css";

const NAMES: Readonly<Record<ButtonVariant, string>> = {
  primary: "Primary",
  secondary: "Secondary",
  quiet: "Quiet",
  danger: "Danger",
};
const VIEWS = ["As list", "As cards"] as const;

/** One button of each variant in the same state, named after it. */
function VariantRow({ state, ...props }: Readonly<{ state: string; disabled?: boolean; isBusy?: boolean }>) {
  return (
    <div className={styles.row} role="group" aria-label={`${state} buttons`}>
      {BUTTON_VARIANTS.map((variant) => (
        <Button key={variant} variant={variant} {...props}>
          {NAMES[variant]} {state.toLowerCase()}
        </Button>
      ))}
    </div>
  );
}

/** Buttons that change state when asked, to see that none of them changes size. */
function LiveStates() {
  const [view, setView] = useState<(typeof VIEWS)[number]>("As list");
  const [isSending, setIsSending] = useState(false);
  return (
    <>
      <div className={styles.row} role="group" aria-label="View">
        {VIEWS.map((choice) => (
          <Button key={choice} aria-pressed={choice === view} onClick={() => setView(choice)}>
            {choice}
          </Button>
        ))}
        <Button aria-pressed disabled>
          Pressed and disabled
        </Button>
      </div>
      <div className={styles.row}>
        <Button variant="primary" isBusy={isSending}>
          Send order
        </Button>
        <Button variant="quiet" aria-pressed={isSending} onClick={() => setIsSending(!isSending)}>
          Hold it busy
        </Button>
      </div>
    </>
  );
}

export function ButtonsDemo() {
  return (
    <Panel title="Buttons" actions={<Button>Panel action</Button>}>
      <div className={styles.stack}>
        <div className={styles.row}>
          <Button variant="primary">Run query</Button>
          <Button>Secondary</Button>
          <Button variant="quiet">Discard</Button>
          <Button variant="danger">Cancel</Button>
        </div>
        <VariantRow state="Disabled" disabled />
        <VariantRow state="Busy" isBusy />
        <LiveStates />
        <div className={styles.row}>
          {BUTTON_VARIANTS.map((variant) => (
            <ButtonLink key={variant} href="#buttons" variant={variant}>
              {NAMES[variant]} link
            </ButtonLink>
          ))}
        </div>
      </div>
    </Panel>
  );
}
