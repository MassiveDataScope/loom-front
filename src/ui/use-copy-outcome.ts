import { useLayoutEffect, useRef, useState } from "react";
import type { CopyLabels } from "./copy-labels.js";

/** How long the outcome stands in the button's place of its words. */
const OUTCOME_MS = 2000;

/**
 * Copies a text on demand and holds what came of it for a moment. Only the latest attempt at the current text counts.
 */
export function useCopyOutcome(text: string, copy: (text: string) => Promise<void>) {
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

  const run = async () => {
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

  return { outcome, run };
}
