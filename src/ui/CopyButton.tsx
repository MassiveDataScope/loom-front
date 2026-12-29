import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "./Button.js";
import { DEFAULT_COPY_LABELS, type CopyLabels } from "./copy-labels.js";

/** How long the outcome stands in the button's place of its words. */
const OUTCOME_MS = 2000;

export interface CopyButtonProps {
  /** What is copied. */
  readonly text: string;
  /** The words of the button. */
  readonly label: string;
  /** A fuller accessible name, which should contain `label`, such as "Copy the request id". */
  readonly name?: string;
  readonly labels?: Partial<CopyLabels>;
  /** By default, the browser's clipboard, which a page only has over HTTPS or on localhost. */
  readonly copy?: (text: string) => Promise<void>;
  /** Of the button, as a `Tooltip` around this sets it. */
  readonly "aria-describedby"?: string;
}

/** A button that copies a text and says, on itself and to a screen reader, whether it could. */
export function CopyButton({
  text,
  label,
  name,
  labels: labelOverrides,
  copy = async (value) => navigator.clipboard.writeText(value),
  "aria-describedby": describedBy,
}: Readonly<CopyButtonProps>) {
  const labels = { ...DEFAULT_COPY_LABELS, ...labelOverrides };
  const [outcome, setOutcome] = useState<keyof CopyLabels>();
  const latest = useRef(0);
  const reset = useRef<number>(undefined);

  // What was said, and any answer still to come, is about this text alone.
  useLayoutEffect(
    () => () => {
      latest.current += 1;
      window.clearTimeout(reset.current);
      setOutcome(undefined);
    },
    [text],
  );

  const handleClick = async () => {
    const attempt = ++latest.current;
    window.clearTimeout(reset.current);
    setOutcome(undefined);
    let result: keyof CopyLabels = "copied";
    try {
      await copy(text);
    } catch {
      result = "failed";
    }
    if (attempt !== latest.current) return;
    setOutcome(result);
    reset.current = window.setTimeout(() => setOutcome(undefined), OUTCOME_MS);
  };

  const said = outcome === undefined ? undefined : labels[outcome];

  return (
    <>
      <Button
        aria-label={said === undefined ? name : undefined}
        aria-describedby={describedBy}
        onClick={() => void handleClick()}
      >
        {said ?? label}
      </Button>
      {/* Always there: a live region added together with its words is not announced. */}
      <span role="status" className="nt-sr-only">
        {said}
      </span>
    </>
  );
}
