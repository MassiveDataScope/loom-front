import { useId, useSyncExternalStore } from "react";
import { CsvDocument, type CsvOptions, type TabularSource } from "../data/index.js";
import { Button } from "../ui/index.js";
import { DEFAULT_CSV_BUTTON_LABELS, type CsvButtonLabels } from "./csv-labels.js";
import { FileDownload } from "./file-download.js";
import { ShownStatus, type GridStatusInput } from "./shown-status.js";
import styles from "./CsvButton.module.css";

export interface CsvButtonProps {
  readonly source: TabularSource;
  /**
   * The host's view of the execution; without it, what the source says of itself. Only the host knows that the server
   * cut the answer short: without `status`, nothing here can say so.
   */
  readonly status?: GridStatusInput;
  /** Used as it is, with `.csv` added when it is missing. */
  readonly fileName: string;
  readonly options?: CsvOptions;
  readonly labels?: Partial<CsvButtonLabels> | undefined;
}

/**
 * Downloads the rows a source holds as a CSV file (see `CsvDocument`). When they are not the whole answer it says so
 * before being pressed, and still downloads them. It cannot be used while there is nothing to read.
 */
export function CsvButton({ source, status, fileName, options, labels: overrides }: CsvButtonProps) {
  const labels = { ...DEFAULT_CSV_BUTTON_LABELS, ...overrides };
  const { completeness, firstRow = 0 } = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
  const shown = ShownStatus.from(status ?? ShownStatus.ofCompleteness(completeness), completeness);
  const noteId = useId();
  const isAvailable = !shown.isIdle && source.columns.length > 0;
  // The source too: it may still be open, or have let go of its first rows.
  const isWhole = shown.kind === "complete" && completeness === "complete" && firstRow === 0;
  const isPartial = isAvailable && !isWhole;

  const download = () => {
    // A source thrown away tells nobody, and has nothing left to save.
    if (isAvailable && source.columns.length > 0)
      FileDownload.csv(fileName).save(CsvDocument.of(source, options).toBlob());
  };

  return (
    <div className={styles.csv}>
      <Button
        className={styles.download}
        aria-disabled={isAvailable ? undefined : true}
        aria-describedby={isPartial ? noteId : undefined}
        onClick={download}
      >
        {labels.download}
      </Button>
      {isPartial ? (
        <span id={noteId} className={styles.partial}>
          {labels.partial}
        </span>
      ) : null}
    </div>
  );
}
