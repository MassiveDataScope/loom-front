import { useEffect, useLayoutEffect, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChartKeys, type ChartPlace } from "./chart-keys.js";
import { chartPointerOf, type ChartModel, type ChartPointer } from "./chart-model.js";
import type { ChartSpan, SpanProps } from "./chart-span.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import { SpanDrag } from "./span-drag.js";

const EXTENDING_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

/** While a span is being marked, Escape is the drag's: not the chart's, nor a dialog's around it. */
function useEscapeDrops(isActive: boolean, drop: () => void): void {
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      drop();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [isActive, drop]);
}

interface SpanDragOptions {
  readonly onSpanChange: SpanProps["onSpanChange"];
  /** The x the drawing runs over; absent while there is none. */
  readonly domain: readonly [number, number] | undefined;
  readonly scales: PlotScales | undefined;
}

/**
 * A drag is given up, as with Escape, once nothing may change the span or where it began is no longer drawn.
 */
function useKeptDrag(drag: SpanDrag, { onSpanChange, domain }: SpanDragOptions, show: () => void): void {
  const isAllowed = onSpanChange !== undefined;
  const [from, to] = domain ?? [];
  useLayoutEffect(() => {
    drag.keepWithin(isAllowed && from !== undefined && to !== undefined ? [from, to] : undefined);
    show();
  }, [drag, isAllowed, from, to, show]);
}

/**
 * A span marked by dragging across the drawing. A finger drags the page, and only the main button marks: a second button
 * held with it drops the drag, and nothing is chosen. The release is listened to even without `onSpanChange`, so that a
 * drag given up half way still takes its own click.
 */
function useSpanDrag(options: SpanDragOptions) {
  const { onSpanChange, domain, scales } = options;
  const [drag] = useState(() => new SpanDrag());
  const [marked, setMarked] = useState<ChartSpan>();
  const [show] = useState(() => () => setMarked(drag.marked));
  const [drop] = useState(() => () => {
    drag.drop();
    show();
  });
  useEscapeDrops(marked !== undefined, drop);
  useKeptDrag(drag, options, show);

  const isDrawn = domain !== undefined && scales !== undefined;
  // With nothing drawn there is no drag left that a value could matter to.
  const valueAt = (x: number) => (isDrawn ? Math.min(domain[1], Math.max(domain[0], scales.xValueAt(x))) : Number.NaN);
  const cancel = (event: PointerEvent) => {
    drag.cancel(event.pointerId);
    show();
  };
  const plotProps = {
    "data-draggable": onSpanChange && true,
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      drag.forgetClick();
      if (!onSpanChange || !isDrawn || event.pointerType === "touch" || event.button !== 0) return;
      // Held, so that a drag that ends outside the plot still ends here.
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const pointer = chartPointerOf(event);
      drag.press(pointer, valueAt(pointer.x));
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const pointer = chartPointerOf(event);
      const chosen = drag.release(pointer, valueAt(pointer.x));
      show();
      if (chosen) onSpanChange?.(chosen);
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
  };
  /** @returns whether the pointer is over a span being marked, and so reads nothing. */
  const move = (pointer: ChartPointer) => {
    const isMarking = drag.move(pointer, valueAt(pointer.x));
    show();
    return isMarking;
  };
  return { plotProps, move, marked, takeClick: () => drag.takeClick() };
}

/** An end of the span being extended with the keys. */
interface SpanEnd {
  readonly x: number;
  readonly text: string;
}

/** What the span gesture needs of the reading of a chart. */
export interface SpanReading {
  readonly place: ChartPlace | undefined;
  moveTo(place: ChartPlace): void;
  announce(text: string): void;
  close(): void;
}

interface SpanKeysOptions {
  readonly model: ChartModel | undefined;
  readonly reading: SpanReading;
  readonly labels: ChartLabels;
  readonly onSpanChange: SpanProps["onSpanChange"];
  readonly span: SpanProps["span"];
}

/** A span extended with Shift from the point being read, chosen with Enter and dropped with Escape. */
function useSpanKeys({ model, reading, labels, onSpanChange, span }: SpanKeysOptions) {
  const [anchor, setAnchor] = useState<SpanEnd>();
  // A span given from outside may leave the start behind: there is then nothing to extend from.
  if (anchor && span && (anchor.x < span.from || anchor.x > span.to)) setAnchor(undefined);
  const endAt = (at: ChartPlace): SpanEnd => ({ x: model!.spot(at).x, text: model!.read(at).at });
  const ordered = (one: SpanEnd, other: SpanEnd) =>
    (one.x < other.x ? [one, other] : [other, one]) as [SpanEnd, SpanEnd];

  const extended = ((): ChartSpan | undefined => {
    if (!anchor || !model || !reading.place) return undefined;
    const [from, to] = ordered(anchor, endAt(reading.place));
    return from.x < to.x ? { from: from.x, to: to.x } : undefined;
  })();

  function extend(key: string, at: ChartPlace): void {
    const action = new ChartKeys(model!.countOf(at.series), model!.seriesCount).read(key, at);
    if (action?.kind !== "move") return;
    const start = anchor ?? endAt(at);
    setAnchor(start);
    reading.moveTo(action);
    const [from, to] = ordered(start, endAt(action));
    reading.announce(labels.announceSpan(from.text, to.text));
  }

  /** @returns whether the key was the span's. */
  function take({ key, shiftKey }: KeyboardEvent): boolean {
    if (shiftKey && EXTENDING_KEYS.has(key) && reading.place) {
      extend(key, reading.place);
      return true;
    }
    if (key === "Shift") return false;
    setAnchor(undefined);
    if (!extended) return false;
    if (key === "Escape") reading.announce("");
    else if (key === "Enter" || key === " ") onSpanChange!(extended);
    else return false;
    return true;
  }

  function onKeyDown(event: KeyboardEvent, otherwise: (event: KeyboardEvent) => void): void {
    const isBrowsers = event.altKey || event.ctrlKey || event.metaKey;
    if (!onSpanChange || !model || isBrowsers || !take(event)) return otherwise(event);
    event.preventDefault();
    event.stopPropagation();
  }

  const [drop] = useState(() => () => setAnchor(undefined));
  return { extended, onKeyDown, drop };
}

/** What the plot does with a pointer and a key when no span is asked for. */
export interface PlotHandlers {
  onHover(pointer: ChartPointer): void;
  onPick(pointer: ChartPointer): void;
  onPointerLeave(): void;
  onBlur(): void;
  onKeyDown(event: KeyboardEvent): void;
}

export interface ChartSpanOptions extends SpanDragOptions, SpanKeysOptions {
  readonly handlers: PlotHandlers;
}

/**
 * The gestures that ask for a span, over those of the plot, and what its frame needs for them. Without `onSpanChange`
 * they are the plot's alone.
 */
export function useChartSpan({ handlers, ...options }: ChartSpanOptions) {
  const { plotProps, move, marked, takeClick } = useSpanDrag(options);
  const keys = useSpanKeys(options);
  const over: PlotHandlers = {
    onHover: (pointer) => {
      if (move(pointer)) return options.reading.close();
      keys.drop();
      handlers.onHover(pointer);
    },
    onPick: (pointer) => {
      if (!takeClick()) handlers.onPick(pointer);
    },
    onPointerLeave: handlers.onPointerLeave,
    onBlur: () => {
      keys.drop();
      handlers.onBlur();
    },
    onKeyDown: (event) => keys.onKeyDown(event, handlers.onKeyDown),
  };
  const frame = {
    ...(options.onSpanChange && { hint: options.labels.spanHint }),
    plotProps: {
      ...plotProps,
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        keys.drop();
        plotProps.onPointerDown(event);
      },
    },
  };
  return { handlers: over, frame, marked: marked ?? keys.extended };
}
