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

export interface ConfirmDialogLabels extends FormLabels {
  readonly cancel: string;
}

export const DEFAULT_CONFIRM_DIALOG_LABELS: ConfirmDialogLabels = { ...DEFAULT_FORM_LABELS, cancel: "Cancel" };
