import type { CSSProperties } from "react";
import type { ChartLabels } from "./labels.js";
import { Hatch, Outline, type Glyph } from "./marks.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import { TileSwatch } from "./TileSwatch.js";
import styles from "./Chart.module.css";

export interface SwatchProps {
  readonly paint: string;
  readonly dash: string;
  readonly glyph?: Glyph;
}

/** The sizes a swatch is drawn at, in its own units, which are pixels. */
const SWATCH = { width: 32, height: 12, point: 4.5 } as const;

/** A small sample of how a series is drawn: its line, its textured bar or its shape of point. */
export function Swatch({ paint, dash, glyph }: Readonly<SwatchProps>) {
  if (glyph && "tile" in glyph) return <TileSwatch {...glyph.tile} />;
  return (
    <svg
      className={styles.swatch}
      viewBox={`0 0 ${SWATCH.width} ${SWATCH.height}`}
      style={{ "--nt-chart-paint": paint } as CSSProperties}
      aria-hidden="true"
    >
      {glyph === undefined ? (
        <line
          x1="0"
          x2={SWATCH.width}
          y1={SWATCH.height / 2}
          y2={SWATCH.height / 2}
          strokeDasharray={dash || undefined}
        />
      ) : null}
      {glyph && "shape" in glyph ? (
        <polygon
          className={styles.swatchPoint}
          data-shape={glyph.shape}
          points={Outline.of(glyph.shape, [SWATCH.width / 2, SWATCH.height / 2], SWATCH.point).join(" ")}
        />
      ) : null}
      {glyph && "isBand" in glyph ? (
        <g data-band="true">
          <rect className={styles.swatchBand} width={SWATCH.width} height={SWATCH.height} />
          {[1, SWATCH.height - 1].map((y) => (
            <line className={styles.swatchEdge} key={y} x1="0" x2={SWATCH.width} y1={y} y2={y} />
          ))}
        </g>
      ) : null}
      {glyph && "hatch" in glyph ? (
        <g data-hatch={glyph.hatch}>
          <rect
            className={styles.swatchBox}
            data-hollow={glyph.hatch > 0}
            width={SWATCH.width}
            height={SWATCH.height}
          />
          {Hatch.linesIn(glyph.hatch, { x: 0, y: 0, ...SWATCH }).map(([[x1, y1], [x2, y2]]) => (
            <line className={styles.swatchHatch} key={`${x1} ${y1} ${x2} ${y2}`} {...{ x1, y1, x2, y2 }} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}

export interface ChartLegendProps {
  readonly series: readonly SeriesStyle[];
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
}

/** Names the series, when there are several, and the reference lines. */
export function ChartLegend({ series, references, labels }: Readonly<ChartLegendProps>) {
  const named = series.length > 1 ? series : [];
  if (named.length === 0 && references.length === 0) return null;
  return (
    <ul className={styles.legend} aria-label={labels.legend}>
      {named.map(({ column, label, paint, dash, glyph }) => (
        <li key={column} data-picture="entry">
          <Swatch paint={paint} dash={dash} glyph={glyph} />
          {label}
        </li>
      ))}
      {references.map(({ label, value }) => (
        <li key={`reference-${label}`} data-picture="entry">
          <Swatch paint="var(--nt-color-text-muted)" dash="2 3" />
          {label}: {labels.formatNumber(value)}
        </li>
      ))}
    </ul>
  );
}
