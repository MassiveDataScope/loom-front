/** The words of a form. */
export interface FormLabels {
  /** Heads the violations that no field on screen takes. */
  readonly unplaced: string;
}

export const DEFAULT_FORM_LABELS: FormLabels = {
  unplaced: "These could not be shown next to a field:",
};

export interface PeriodLabels {
  readonly from: string;
  readonly to: string;
  /** Warns of a start after the end. */
  readonly inverted: string;
}

export const DEFAULT_PERIOD_LABELS: PeriodLabels = {
  from: "From",
  to: "To",
  inverted: "The start is after the end.",
};

export interface FileFieldLabels {
  /** Refuses a file that weighs more than `maxBytes`. */
  readonly tooLarge: (name: string, maxBytes: number) => string;
  /** Refuses a file that `accept` does not take. */
  readonly wrongType: (name: string) => string;
}

export const DEFAULT_FILE_FIELD_LABELS: FileFieldLabels = {
  tooLarge: (name, maxBytes) => `${name} is too large: at most ${maxBytes.toLocaleString("en")} bytes.`,
  wrongType: (name) => `${name} is not a file of an accepted type.`,
};

export interface ConfirmDialogLabels extends FormLabels {
  readonly cancel: string;
}

export const DEFAULT_CONFIRM_DIALOG_LABELS: ConfirmDialogLabels = { ...DEFAULT_FORM_LABELS, cancel: "Cancel" };
