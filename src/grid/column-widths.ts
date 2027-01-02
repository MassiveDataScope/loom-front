import { useEffect, useRef, useState } from "react";
import type { Column } from "../ui/index.js";

const DEFAULT_COLUMN_WIDTH = 160;
/** Room for a whole instant, to the millisecond. */
const TEMPORAL_COLUMN_WIDTH = 224;
const MIN_COLUMN_WIDTH = 64;
const RESIZE_STEP = 16;

/** How wide each column is: its type's own width until someone resizes it, never narrower than the minimum. */
export function useColumnWidths(columns: readonly Column[], isRightToLeft: boolean) {
  const [widths, setWidths] = useState<Record<number, number>>({});
  const stopResize = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stopResize.current?.(), []);

  const initialWidthOf = (column: number) =>
    columns[column]?.type.family === "temporal" ? TEMPORAL_COLUMN_WIDTH : DEFAULT_COLUMN_WIDTH;
  const widthOf = (column: number) => widths[column] ?? initialWidthOf(column);
  const withWidth = (current: Record<number, number>, column: number, width: number) => ({
    ...current,
    [column]: Math.max(MIN_COLUMN_WIDTH, width),
  });

  function resizeByStep(column: number, direction: 1 | -1): void {
    setWidths((current) =>
      withWidth(current, column, (current[column] ?? initialWidthOf(column)) + direction * RESIZE_STEP),
    );
  }

  /** Follows the pointer until it is released. */
  function startPointerResize(column: number, startX: number): void {
    const startWidth = widthOf(column);
    const onMove = (event: PointerEvent) => {
      const moved = event.clientX - startX;
      setWidths((current) => withWidth(current, column, startWidth + (isRightToLeft ? -moved : moved)));
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      stopResize.current = undefined;
    };
    stopResize.current = stop;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  return { widths, widthOf, resizeByStep, startPointerResize };
}
