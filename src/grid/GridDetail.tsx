import { ColumnTitles } from "../data/column-titles.js";
import type { DataColumn } from "../data/index.js";
import { CellDetail } from "./CellDetail.js";
import type { GridLabels } from "./labels.js";
import type { GridCommands } from "./use-grid-commands.js";
import type { GridPlace } from "./use-grid-place.js";

export interface GridDetailProps {
  readonly fields: readonly DataColumn[];
  readonly detail: GridPlace["detail"];
  readonly labels: GridLabels;
  readonly commands: GridCommands;
}

/** The whole value of the cell that was opened, when one is. */
export function GridDetail({ fields, detail, labels, commands }: Readonly<GridDetailProps>) {
  if (!detail) return null;
  return (
    <CellDetail
      column={new ColumnTitles(fields).titleAt(detail.column)}
      text={detail.text}
      labels={labels}
      onCopy={() => commands.copy(detail.text)}
      onClose={commands.closeDetail}
    />
  );
}
