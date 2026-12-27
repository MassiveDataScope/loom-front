import { useEffect, useRef } from "react";
import type { ChartProblem } from "./series.js";

/** Tells the product about rows a chart cannot draw: once for each, however often the chart renders. */
export function useProblemReport(
  problem: ChartProblem | undefined,
  onProblem: ((problem: ChartProblem) => void) | undefined,
): void {
  const told = useRef<string>(undefined);
  useEffect(() => {
    const key = problem && `${problem.kind} ${problem.row} ${problem.column}`;
    if (key === told.current) return;
    told.current = key;
    if (problem) onProblem?.(problem);
  }, [problem, onProblem]);
}
