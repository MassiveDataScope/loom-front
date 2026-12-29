export interface CsvButtonLabels {
  readonly download: string;
  /** Said beside the button when the file would not be the whole answer. */
  readonly partial: string;
}

export const DEFAULT_CSV_BUTTON_LABELS: CsvButtonLabels = {
  download: "Download CSV",
  partial: "Partial data: the file is not the whole answer",
};
