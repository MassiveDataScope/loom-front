import { useMemo, useState, useSyncExternalStore } from "react";
import type { DataColumn, TabularSnapshot, TabularSource } from "../data/index.js";
import type { ChartSeries } from "./series.js";
import { SeriesPalette, type SeriesStyle } from "./series-palette.js";

export interface ChartSource {
  readonly snapshot: TabularSnapshot;
  readonly columns: readonly DataColumn[];
  /** Rows that left the source before the first one it holds. */
  readonly firstRow: number;
}

/** Follows a source. A new snapshot is what says that the rows behind it changed. */
export function useChartSource(source: TabularSource): ChartSource {
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
  return { snapshot, columns: source.columns, firstRow: snapshot.firstRow ?? 0 };
}

/**
 * What `read` makes of the rows of a source, made again when they change. The rows live behind the source, so what
 * says they changed is its snapshot, or its columns when another result opens.
 *
 * @param read - The same function for as long as what it asks of the rows is the same.
 */
export function useSourceRead<Read>(
  { snapshot, columns }: ChartSource,
  read: (rows: Pick<ChartSource, "snapshot" | "columns">) => Read,
): Read {
  return useMemo(() => read({ snapshot, columns }), [read, snapshot, columns]);
}

/**
 * The colours and patterns of the series of one chart, each kept for as long as the chart lives.
 *
 * @param isFilled - Whether the series are drawn as bars.
 */
export function useSeriesStyles(series: readonly ChartSeries[], isFilled = false): SeriesStyle[] {
  const [palette] = useState(() => new SeriesPalette(isFilled));
  return palette.styles(series);
}
