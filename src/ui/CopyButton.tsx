import { Button } from "./Button.js";
import { DEFAULT_COPY_LABELS, type CopyLabels } from "./copy-labels.js";
import { useCopyOutcome } from "./use-copy-outcome.js";

export interface CopyButtonProps {
  /** What is copied. */
  readonly text: string;
  /** The words of the button. */
  readonly label: string;
  /** A fuller accessible name, which should contain `label`, such as "Copy the request id". */
  readonly name?: string;
  readonly labels?: Partial<CopyLabels> | undefined;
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
  const { outcome, run } = useCopyOutcome(text, copy);

  const said = outcome === undefined ? undefined : labels[outcome];

  return (
    <>
      <Button
        aria-label={said === undefined ? name : undefined}
        aria-describedby={describedBy}
        onClick={() => void run(text)}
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
