import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import type { ChartHandle } from "./chart-props.js";
import { CanvasPlot, type PlotContent, type PlotScales } from "./engine/canvas-plot.js";
import styles from "./Chart.module.css";

export interface PlotViewProps {
  readonly label: string;
  /** `null` clears the drawing; `undefined` keeps the one there is. */
  readonly content: PlotContent | null | undefined;
  onScales(scales: PlotScales | undefined): void;
  readonly imageRef?: Ref<ChartHandle> | undefined;
}

/** The canvas of a chart. Hidden from assistive technology: the chart around it speaks for it. */
export function PlotView({ label, content, onScales, imageRef }: Readonly<PlotViewProps>) {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<CanvasPlot>(undefined);

  useLayoutEffect(() => {
    const plot = new CanvasPlot(hostRef.current!, label, onScales);
    plotRef.current = plot;
    return () => plot.destroy();
  }, [label, onScales]);

  useLayoutEffect(() => {
    if (content) plotRef.current?.draw(content);
    if (content === null) {
      plotRef.current?.clear();
      onScales(undefined);
    }
  }, [content, label, onScales]);

  useImperativeHandle(
    imageRef,
    () => ({
      toImage: async () => {
        // Loaded when asked for: a product that takes no picture downloads none of it.
        const { ChartPicture } = await import("./chart-picture.js");
        const root = hostRef.current?.closest<HTMLElement>("[data-chart]");
        if (!root) return null;
        plotRef.current?.redraw();
        return new ChartPicture(root).toBlob();
      },
    }),
    [],
  );

  return <div ref={hostRef} className={styles.canvas} aria-hidden="true" />;
}
