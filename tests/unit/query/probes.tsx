import { act, render, type RenderResult } from "@testing-library/react";
import { StrictMode, useLayoutEffect, type ReactNode } from "react";
import { QueryStore, QueryStoreProvider, useRead, type Read } from "../../../src/query";

export const MODES = [
  { mode: "StrictMode", isStrict: true },
  { mode: "no StrictMode", isStrict: false },
] as const;

/** A screen drawn over one store, which a test redraws and inspects. */
export class Screen {
  private drawn: RenderResult | undefined;

  constructor(
    private readonly isStrict: boolean,
    readonly store = new QueryStore(),
  ) {}

  async show(content: ReactNode): Promise<void> {
    const tree = <QueryStoreProvider store={this.store}>{content}</QueryStoreProvider>;
    const whole = this.isStrict ? <StrictMode>{tree}</StrictMode> : tree;
    await act(async () => {
      if (this.drawn) this.drawn.rerender(whole);
      else this.drawn = render(whole);
    });
  }

  get text(): string {
    return this.drawn?.container.textContent ?? "";
  }
}

interface ProbeProps {
  readonly read: Read<string>;
  readonly label?: string;
  readonly keepsPrevious?: boolean;
  /** Told what each commit of the probe says. */
  readonly onPaint?: (words: string) => void;
}

/** What a read says, in one line. */
export function Probe({ read, label = "probe", keepsPrevious, onPaint }: ProbeProps) {
  const { state, retry } = useRead(read, { keepsPrevious });
  const words =
    state.status === "ready"
      ? `${state.value}${state.isPrevious ? " previous" : ""}${state.isRefreshing ? " refreshing" : ""}${state.refreshError ? ` !${state.refreshError.code}` : ""}`
      : state.status === "failed"
        ? `failed ${state.error.code}`
        : "loading";
  useLayoutEffect(() => {
    onPaint?.(words);
  });
  return (
    <p>
      [{words}]<button onClick={retry}>{`retry ${label}`}</button>
    </p>
  );
}
