import { useState, type KeyboardEvent } from "react";
import type { DataColumn } from "../data/index.js";
import { ChartKeys, type ChartPlace } from "./chart-keys.js";
import type { ChartLabels } from "./labels.js";
import type { SeriesData } from "./series-data.js";
import type { ChartSelection, ChartSeries } from "./series.js";

/** The focused point, kept by its row's place in the whole result, which stays put while older rows leave. */
interface Focus {
  readonly columns: readonly DataColumn[];
  readonly place: number;
  readonly series: number;
}

export interface ChartFocusOptions {
  /** Absent while there is nothing to explore. */
  readonly data: SeriesData | undefined;
  readonly columns: readonly DataColumn[];
  readonly firstRow: number;
  readonly series: readonly ChartSeries[];
  readonly labels: ChartLabels;
  readonly onSelect?: ((selection: ChartSelection) => void) | undefined;
  readonly selection?: ChartSelection | undefined;
}

/** The point a person is reading, what is announced about it and what they select. */
export function useChartFocus({ data, columns, firstRow, series, labels, onSelect, selection }: ChartFocusOptions) {
  const [focus, setFocus] = useState<Focus>();
  const [announcement, setAnnouncement] = useState("");
  // The place a selection was made at, so that its mark follows its row while older rows leave.
  const [selectedPlaces] = useState(() => new WeakMap<ChartSelection, number>());

  const place = ((): ChartPlace | undefined => {
    if (!data || data.count === 0 || focus?.columns !== columns) return undefined;
    // A row that has left reads as the first point still held.
    const position = Math.max(0, data.positionOfRow(focus.place - firstRow));
    return { position, series: Math.min(focus.series, series.length - 1) };
  })();

  function show({ position, series: index }: ChartPlace): void {
    if (data) setFocus({ columns, place: firstRow + data.rowAt(position), series: index });
  }

  /** Shows a point and reads it out. Data that arrives later is never read out. */
  function moveTo(next: ChartPlace): void {
    if (!data) return;
    show(next);
    const { position } = next;
    const label = series[next.series]?.label ?? "";
    setAnnouncement(labels.announce(data.xName, data.xText(position), label, data.valueText(next.series, position)));
  }

  function select({ position, series: index }: ChartPlace): void {
    const column = series[index]?.column;
    if (!data || column === undefined) return;
    const picked: ChartSelection = { kind: "row", series: column, row: data.rowAt(position) };
    selectedPlaces.set(picked, firstRow + picked.row);
    onSelect?.(picked);
  }

  function close(): void {
    setFocus(undefined);
    setAnnouncement("");
  }

  function onKeyDown(event: KeyboardEvent): void {
    // With a modifier the key is the browser's, such as Alt + Left to go back.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const action = new ChartKeys(data?.count ?? 0, series.length).read(event.key, place);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action.kind === "move") return moveTo(action);
    if (action.kind === "close") return close();
    if (place) select(place);
  }

  /** The row the given selection marks now, if it is still held. */
  function selected(): { readonly series: number; readonly position: number } | undefined {
    if (!selection || !data) return undefined;
    let held = selectedPlaces.get(selection);
    if (held === undefined) {
      held = firstRow + selection.row;
      selectedPlaces.set(selection, held);
    }
    const position = data.positionOfRow(held - firstRow);
    const index = series.findIndex(({ column }) => column === selection.series);
    return position < 0 || index < 0 ? undefined : { series: index, position };
  }

  return { place, announcement, selected: selected(), show, select, close, onKeyDown };
}
