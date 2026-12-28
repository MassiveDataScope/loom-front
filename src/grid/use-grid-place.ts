import { useLayoutEffect, useState } from "react";
import { GridPlaces, type Position } from "./grid-places.js";
import type { GridResult } from "./use-grid-result.js";

/** The active place and the open detail. Positions go in and come out counted among the rows held. */
export function useGridPlace({ fields, firstRow, rowCount, columnCount }: GridResult) {
  const [focus, setFocus] = useState<Position>({ row: 0, column: 0 });
  const [detail, setDetail] = useState<(Position & { text: string }) | null>(null);
  // `focus` and `detail` store the row's place in the whole result; everything else counts among the rows held.
  const places = new GridPlaces(firstRow, rowCount, columnCount);
  // A new result may be smaller than the old one: the focus actually used is always inside it,
  // otherwise no cell would be a tab stop and the grid would be unreachable by keyboard.
  const focused = places.clamp(places.toHeld(focus));

  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- runs before the grid's other layout effects
    setFocus({ row: 0, column: 0 });
    setDetail(null);
  }, [fields]);

  return {
    places,
    focused,
    detail,
    focusOn: (at: Position) => setFocus(places.toResult(at)),
    openDetail: (at: Position, text: string) => setDetail({ ...places.toResult(at), text }),
    closeDetail: () => setDetail(null),
  };
}

export type GridPlace = ReturnType<typeof useGridPlace>;
