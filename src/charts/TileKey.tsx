import type { TileLook } from "./textures.js";
import { TileSwatch } from "./TileSwatch.js";
import styles from "./Chart.module.css";

export interface TileKeyProps {
  readonly name: string;
  readonly entries: readonly (TileLook & { readonly text: string })[];
}

/** What each look of tile stands for. */
export function TileKey({ name, entries }: Readonly<TileKeyProps>) {
  return (
    <ul className={styles.legend} aria-label={name}>
      {entries.map(({ text, ...look }) => (
        <li key={`${look.paint} ${text}`} data-picture="entry">
          <TileSwatch {...look} />
          {text}
        </li>
      ))}
    </ul>
  );
}
