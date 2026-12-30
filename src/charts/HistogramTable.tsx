import type { HistogramBins } from "./histogram-bins.js";
import type { ChartLabels } from "./labels.js";
import styles from "./Chart.module.css";

export interface HistogramTableProps {
  readonly bins: HistogramBins;
  readonly labels: ChartLabels;
}

/** The intervals and their counts, which the rows themselves do not say. */
export function HistogramTable({ bins, labels }: Readonly<HistogramTableProps>) {
  return (
    <table className={styles.summary}>
      <caption className="nt-sr-only">{labels.intervals}</caption>
      <thead>
        <tr>
          <th scope="col">{bins.columnTitle}</th>
          <th scope="col">{labels.count}</th>
        </tr>
      </thead>
      <tbody>
        {bins.bins.map(({ from, to, includesTo, count }) => (
          <tr key={from}>
            <th scope="row">{labels.interval(from, to, includesTo)}</th>
            <td>{labels.formatNumber(count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
