import type { ChartLabels } from "./labels.js";
import type { ChartState } from "./series.js";
import type { TileLook } from "./textures.js";

export interface StateLook extends TileLook {
  readonly text: string;
}

const NEUTRAL = "var(--nt-color-text-muted)";

/** How each state the product describes looks, and how one it does not: hollow, neutral and under its own name. */
export class StateLooks {
  private readonly described: ReadonlyMap<string, StateLook>;

  constructor(
    states: readonly ChartState[],
    private readonly labels: ChartLabels,
  ) {
    this.described = new Map(
      states.map(({ value, label, tone, texture }) => {
        const paint = tone === "neutral" ? NEUTRAL : `var(--nt-color-${tone})`;
        return [value, { text: label, paint, texture, forcedTexture: texture }];
      }),
    );
  }

  of(state: string | undefined): StateLook {
    const look = state === undefined ? undefined : this.described.get(state);
    const text = state ?? this.labels.noData;
    return look ?? { text, paint: NEUTRAL, texture: "outline", forcedTexture: "outline", isHollow: true };
  }

  /** Every described state and then each other one there is. */
  key(present: Iterable<string | undefined>): readonly StateLook[] {
    const others = [...new Set(present)].filter((state) => state === undefined || !this.described.has(state));
    return [...this.described.values(), ...others.map((state) => this.of(state))];
  }
}
