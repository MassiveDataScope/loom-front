import { useState, type KeyboardEvent } from "react";
import type { DataColumn } from "../data/index.js";
import { ChartKeys, type ChartPlace } from "./chart-keys.js";
import type { ChartModel } from "./chart-model.js";
import type { ChartLabels } from "./labels.js";
import type { ChartSelection, RowSelection } from "./series.js";

/** The focused element, kept by what names it while the source moves on. */
interface Focus {
  readonly columns: readonly DataColumn[];
  readonly id: number;
  readonly series: number;
  readonly byPointer: boolean;
}

export interface ChartFocusOptions<Selection extends ChartSelection> {
  /** Absent while there is nothing to explore. */
  readonly model: ChartModel<Selection> | undefined;
  readonly columns: readonly DataColumn[];
  readonly firstRow: number;
  readonly labels: ChartLabels;
  readonly onSelect: ((selection: Selection) => void) | undefined;
  readonly selection: ChartSelection | undefined;
}

/** The focused element and where it is now: nowhere in another result, or while the chart does not show it. */
function useFocusedPlace(model: ChartModel | undefined, columns: readonly DataColumn[]) {
  const [focus, setFocus] = useState<Focus>();
  const place = ((): ChartPlace | undefined => {
    if (!model || focus?.columns !== columns) return undefined;
    const series = Math.min(model.seriesOf?.(focus.id) ?? focus.series, model.seriesCount - 1);
    const position = model.countOf(series) ? model.positionOf(focus.id, series) : undefined;
    return position === undefined ? undefined : { position, series };
  })();
  return { focus, setFocus, place };
}

/** The element a person is reading, what is announced about it and what they select. */
export function useChartFocus<Selection extends ChartSelection>({
  model,
  columns,
  firstRow,
  labels,
  onSelect,
  selection,
}: ChartFocusOptions<Selection>) {
  const { focus, setFocus, place } = useFocusedPlace(model, columns);
  const [announcement, announce] = useState("");
  // The place in the whole result a row was selected at, so that its mark follows it while older rows leave.
  const [selectedRows] = useState(() => new WeakMap<RowSelection, number>());

  function show(next: ChartPlace, byPointer: boolean): void {
    if (model) setFocus({ columns, id: model.idOf(next), series: next.series, byPointer });
  }

  /** Shows an element and reads it out. Data that arrives later is never read out. */
  function moveTo(next: ChartPlace): void {
    if (!model) return;
    show(next, false);
    const { name, at, series, value, total } = model.read(next);
    const said = labels.announce(name, at, series, value);
    announce(total === undefined ? said : labels.announceTotal(said, total));
  }

  function select(at: ChartPlace): void {
    const picked = model?.selectionOf(at);
    if (!picked) return;
    if (picked.kind === "row") selectedRows.set(picked, firstRow + picked.row);
    onSelect?.(picked);
  }

  function close(): void {
    setFocus(undefined);
    announce("");
  }

  /** A pointer that leaves takes with it only what it opened. */
  function leave(): void {
    if (focus?.byPointer) close();
  }

  function onKeyDown(event: KeyboardEvent): void {
    // With a modifier the key is the browser's, such as Alt + Left to go back.
    if (!model || event.altKey || event.ctrlKey || event.metaKey) return;
    const across = place && ((series: number) => model.across(place, series));
    const keys = new ChartKeys(model.countOf(place?.series ?? 0), model.seriesCount, across);
    const action = keys.read(event.key, place);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action.kind === "move") return moveTo(action);
    if (action.kind === "close") return close();
    if (place) select(place);
  }

  /** Where the given selection is now, if what it names is still held. */
  function selected(): ChartPlace | undefined {
    if (!selection || !model) return undefined;
    if (selection.kind !== "row") return model.locate(selection);
    let held = selectedRows.get(selection);
    if (held === undefined) {
      held = firstRow + selection.row;
      selectedRows.set(selection, held);
    }
    return model.locate({ ...selection, row: held - firstRow });
  }

  return { place, announcement, selected: selected(), show, moveTo, announce, select, close, leave, onKeyDown };
}
