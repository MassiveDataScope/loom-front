import { useLayoutEffect, useRef } from "react";
import { Button } from "../ui/index.js";
import styles from "./Chart.module.css";

/** The way out of a span, for a finger and a keyboard. The chart takes the focus back when the button that had it goes. */
export function SpanReset({ label, onShowAll }: Readonly<{ label: string; onShowAll: () => void }>) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current!;
    const plot = own.closest("[data-chart]")?.querySelector<HTMLElement>('[role="application"]');
    return () => {
      if (document.activeElement === own) plot?.focus();
    };
  }, []);
  return (
    <Button ref={button} className={styles.spanReset} onClick={onShowAll}>
      {label}
    </Button>
  );
}
