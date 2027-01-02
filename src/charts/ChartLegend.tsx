import type { CSSProperties } from "react";
import type { ChartLabels } from "./labels.js";
import { hatchLinesIn, outlineOf, type Glyph } from "./marks.js";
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
      <SwatchMark dash={dash} glyph={glyph} />
    </svg>
  );
}

interface SwatchMarkProps {
  readonly dash: string;
  readonly glyph: Exclude<Glyph, { readonly tile: unknown }> | undefined;
}

function SwatchMark({ dash, glyph }: Readonly<SwatchMarkProps>) {
  if (glyph === undefined) {
    return (
      <line
        x1="0"
        x2={SWATCH.width}
        y1={SWATCH.height / 2}
        y2={SWATCH.height / 2}
        strokeDasharray={dash || undefined}
      />
    );
  }
  if ("shape" in glyph) {
    return (
      <polygon
        className={styles.swatchPoint}
        data-shape={glyph.shape}
        points={outlineOf(glyph.shape, [SWATCH.width / 2, SWATCH.height / 2], SWATCH.point).join(" ")}
      />
    );
  }
  if ("isBand" in glyph) {
    return (
      <g data-band="true">
        <rect className={styles.swatchBand} width={SWATCH.width} height={SWATCH.height} />
        {[1, SWATCH.height - 1].map((y) => (
          <line className={styles.swatchEdge} key={y} x1="0" x2={SWATCH.width} y1={y} y2={y} />
        ))}
      </g>
    );
  }
  return (
    <g data-hatch={glyph.hatch}>
      <rect className={styles.swatchBox} data-hollow={glyph.hatch > 0} width={SWATCH.width} height={SWATCH.height} />
      {hatchLinesIn(glyph.hatch, { x: 0, y: 0, ...SWATCH }).map(([[x1, y1], [x2, y2]]) => (
        <line className={styles.swatchHatch} key={`${x1} ${y1} ${x2} ${y2}`} {...{ x1, y1, x2, y2 }} />
      ))}
    </g>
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
      {named.map(({ label, paint, dash, glyph }, index) => (
        <li key={index} data-picture="entry">
          <Swatch paint={paint} dash={dash} glyph={glyph} />
          {label}
        </li>
      ))}
      {references.map(({ label, value }) => (
        <li key={`reference-${label}`} data-picture="entry">
          <Swatch paint="var(--nt-color-text)" dash="2 3" />
          {label}: {labels.formatNumber(value)}
        </li>
      ))}
    </ul>
  );
}
