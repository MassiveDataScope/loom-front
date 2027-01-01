import type { CSSProperties } from "react";
import { textureDotsIn, textureLinesIn, type TileLook } from "./textures.js";
import styles from "./Chart.module.css";

const SWATCH = { x: 0, y: 0, width: 32, height: 12 } as const;

/** A small sample of a tile: its fill and texture, and what forced colours show instead. */
export function TileSwatch({ paint, texture, forcedTexture, isHollow }: Readonly<TileLook>) {
  const part = isHollow ? "always" : "normal";
  return (
    <svg
      className={styles.tileSwatch}
      viewBox={`0 0 ${SWATCH.width} ${SWATCH.height}`}
      style={{ "--nt-chart-paint": paint } as CSSProperties}
      aria-hidden="true"
    >
      <rect data-hollow={isHollow === true} data-forced={forcedTexture} {...SWATCH} />
      {texture === forcedTexture ? (
        <TileInk texture={texture} part={part} />
      ) : (
        <>
          <TileInk texture={texture} part={part} />
          <TileInk texture={forcedTexture} part="forced" />
        </>
      )}
    </svg>
  );
}

/** The strokes and dots of a texture: in the ground's colour over a fill, in the tile's own without one. */
function TileInk({ texture, part }: Readonly<{ texture: TileLook["texture"]; part: string }>) {
  return (
    <g data-part={part}>
      {textureLinesIn(texture, SWATCH).map(([[x1, y1], [x2, y2]]) => (
        <line key={`${x1} ${y1} ${x2} ${y2}`} {...{ x1, y1, x2, y2 }} />
      ))}
      {textureDotsIn(texture, SWATCH).map(({ x, y, width }) => (
        <circle key={`${x} ${y}`} cx={x + width / 2} cy={y + width / 2} r={width / 2} />
      ))}
    </g>
  );
}
