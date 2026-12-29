/** The words of the screen that failed. None of them comes from the error. */
export interface ErrorBoundaryLabels {
  readonly title: string;
  readonly message: string;
  readonly retry: string;
  /** Precedes the trace id, which support asks for. */
  readonly reference: string;
}

export const DEFAULT_ERROR_BOUNDARY_LABELS: ErrorBoundaryLabels = {
  title: "Something went wrong",
  message: "This part could not be shown.",
  retry: "Try again",
  reference: "Reference for support",
};
