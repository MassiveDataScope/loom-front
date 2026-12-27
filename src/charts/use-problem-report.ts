import { useEffect, useRef } from "react";
import type { ChartProblem } from "./series.js";

/** Rows a chart cannot draw, as found among those its source holds. */
export interface RowFault {
  readonly kind: ChartProblem["kind"];
  /** Among the rows the source holds. */
  readonly row: number;
  readonly column: string;
  /** The message of the problem, for the row numbered over every row the source has had. */
  readonly write: (row: number, column: string) => string;
}

/**
 * The problem a fault stands for, told to the product once for each, however often the chart renders.
 *
 * @param firstRow - Rows that left the source before the first one it holds.
 */
export function useProblemReport(
  fault: RowFault | undefined,
  firstRow: number,
  onProblem: ((problem: ChartProblem) => void) | undefined,
): ChartProblem | undefined {
  let problem: ChartProblem | undefined;
  if (fault) {
    const { kind, column, write } = fault;
    const row = firstRow + fault.row;
    problem = { kind, row, column, message: write(row, column) };
  }
  const told = useRef<string>(undefined);
  useEffect(() => {
    const key = problem && `${problem.kind} ${problem.row} ${problem.column}`;
    if (key === told.current) return;
    told.current = key;
    if (problem) onProblem?.(problem);
  }, [problem, onProblem]);
  return problem;
}
