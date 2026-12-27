import { lazy, Suspense, useState, type ReactNode } from "react";
import type { TabularSource } from "../data/index.js";
import type { GridStatusInput } from "../grid/shown-status.js";
import { Button, Progress } from "../ui/index.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import styles from "./Chart.module.css";

/** Loaded on first opening, so a chart nobody opens as a table costs nothing for it. */
const Table = lazy(() => import("../grid/ResultsGrid.js").then((module) => ({ default: module.ResultsGrid })));

export interface ChartTableProps {
  /** The chart's name, which names the table too. */
  readonly label: string;
  readonly source: TabularSource;
  readonly status: GridStatusInput;
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
  readonly summary: ReactNode;
}

/** The same rows as a table, unreduced, behind a button. */
export function ChartTable({ label, source, status, references, labels, summary }: Readonly<ChartTableProps>) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className={styles.tableArea}>
      <Button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        {isOpen ? labels.hideTable : labels.showTable}
      </Button>
      {isOpen ? (
        <div className={styles.tableRegion} data-testid="chart-table">
          {references.length > 0 ? (
            <ul className={styles.legend} aria-label={labels.references}>
              {references.map(({ label: name, value }) => (
                <li key={name}>
                  {name}: {labels.formatNumber(value)}
                </li>
              ))}
            </ul>
          ) : null}
          {summary}
          <div className={styles.table}>
            <Suspense fallback={<Progress label={labels.running} />}>
              <Table buffer={source} status={status} labels={{ ...labels.table, gridName: label }} />
            </Suspense>
          </div>
        </div>
      ) : null}
    </div>
  );
}
