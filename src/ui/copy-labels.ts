export interface CopyLabels {
  readonly copied: string;
  readonly failed: string;
}

export const DEFAULT_COPY_LABELS: CopyLabels = {
  copied: "Copied",
  failed: "Could not copy",
};
