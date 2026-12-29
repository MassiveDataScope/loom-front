import type { ChartPlace } from "./chart-keys.js";
import type { ChartModel, ChartSpot } from "./chart-model.js";
import { ChartDetail } from "./ChartDetail.js";
import { DetailAnchor } from "./detail-anchor.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import { SpotMarker } from "./SpotMarker.js";

export interface ChartMarksProps {
  readonly model: ChartModel | undefined;
  /** The element being read and the selected one, when there are. */
  readonly reading: { readonly place: ChartPlace | undefined; readonly selected: ChartPlace | undefined };
  /** Absent until the drawing is measured: nothing can be marked before. */
  readonly scales: PlotScales | undefined;
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
}

/** Over the drawing: the mark of the selection, those of the element being read and its detail. */
export function ChartMarks({ model, reading, scales, references, labels }: Readonly<ChartMarksProps>) {
  const { place, selected } = reading;
  if (!model) return null;

  const marker = (kind: string, spot: ChartSpot) =>
    scales ? <SpotMarker key={`${kind}-${spot.series}`} kind={kind} spot={spot} scales={scales} /> : null;

  const anchor = place && scales ? DetailAnchor.of(model.spot(place), scales) : DetailAnchor.UNMEASURED;

  return (
    <>
      {selected ? marker("selected", model.spot(selected)) : null}
      {place ? model.spots(place).map((spot) => marker(spot.series === place.series ? "active" : "focus", spot)) : null}
      {place ? (
        <ChartDetail anchor={anchor} content={model.detail(place)} references={references} labels={labels} />
      ) : null}
    </>
  );
}
