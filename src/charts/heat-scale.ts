import { evenEdges, intervalOf } from "./edges.js";
import type { ChartLabels } from "./labels.js";
import type { TileLook } from "./textures.js";

/** From less to more, with more ink each when there is no colour. */
const STEPS: readonly TileLook[] = (["outline", "diagonal", "dense", "crossed", "solid"] as const).map(
  (forcedTexture, step) => ({ paint: `var(--nt-color-heat-${step + 1})`, texture: "solid", forcedTexture }),
);

/** A cell with no data: hollow with a dash, so that it is not taken for the lowest step. */
export const NO_DATA_STEP: TileLook = {
  paint: "var(--nt-color-heat-none)",
  texture: "dash",
  forcedTexture: "dash",
  isHollow: true,
};

/**
 * Five steps of equal width from the lowest value to the highest, each holding its start and the last one its end too.
 * Values all one and the same take the middle step.
 */
export class HeatScale {
  private readonly edges: readonly number[];

  constructor(private readonly span: readonly [number, number] | undefined) {
    this.edges = span && span[0] !== span[1] ? evenEdges(span[0], span[1], STEPS.length) : [];
  }

  stepOf(value: number | null): TileLook {
    if (value === null) return NO_DATA_STEP;
    return STEPS[this.edges.length > 0 ? intervalOf(this.edges, value) : STEPS.length >> 1]!;
  }

  /** Each step in use with the values it covers. */
  key(labels: ChartLabels): readonly (TileLook & { readonly text: string })[] {
    const last = this.edges.length - 2;
    const steps = this.edges.slice(1).map((to, step) => ({
      ...STEPS[step]!,
      text: labels.interval(this.edges[step]!, to, step === last),
    }));
    const only =
      this.span && steps.length === 0
        ? [{ ...this.stepOf(this.span[0]), text: labels.formatNumber(this.span[0]) }]
        : [];
    return [...steps, ...only, { ...NO_DATA_STEP, text: labels.noData }];
  }
}
