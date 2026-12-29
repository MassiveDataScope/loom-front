/** `warning` lasts through the end of the count, at zero. Only a session that cannot be extended is `dismissed`. */
type CountdownState =
  | { readonly kind: "unknown" }
  | { readonly kind: "quiet" | "warning"; readonly endsAt: number; readonly canExtend: boolean }
  | { readonly kind: "dismissed"; readonly endsAt: number };

/**
 * How long a session has left and whether the person is being warned of it. That it has run out is read from the
 * clock, never kept: time goes by with nobody told, as while the computer sleeps.
 */
export class Countdown {
  private state: CountdownState = { kind: "unknown" };

  constructor(
    private readonly now: () => number,
    private readonly warnMs: number,
  ) {}

  /** Milliseconds; `Infinity` until the server has said. */
  get left(): number {
    return this.state.kind === "unknown" ? Infinity : Math.max(0, this.state.endsAt - this.now());
  }

  get isShort(): boolean {
    return this.left <= this.warnMs;
  }

  get isWarning(): boolean {
    return this.state.kind === "warning";
  }

  get isDismissed(): boolean {
    return this.state.kind === "dismissed";
  }

  get canExtend(): boolean {
    return "canExtend" in this.state && this.state.canExtend;
  }

  /** Whether the server has said that no activity will extend it. */
  get isFixed(): boolean {
    return this.state.kind !== "unknown" && !this.canExtend;
  }

  /** What the server says now. A warning stays until `warn` or `calm` decides again. */
  take(endsAt: number, canExtend: boolean): void {
    if (this.isDismissed && !canExtend) this.state = { kind: "dismissed", endsAt };
    else this.state = { kind: this.isWarning ? "warning" : "quiet", endsAt, canExtend };
  }

  runOut(): void {
    this.take(this.now(), this.canExtend);
  }

  /** Does nothing once the person has dismissed it. */
  warn(): void {
    if (this.state.kind === "quiet") this.state = { ...this.state, kind: "warning" };
  }

  calm(): void {
    if (this.state.kind === "warning") this.state = { ...this.state, kind: "quiet" };
  }

  /** @returns Whether there was a warning that could be dismissed. */
  dismiss(): boolean {
    if (this.state.kind !== "warning" || this.state.canExtend) return false;
    this.state = { kind: "dismissed", endsAt: this.state.endsAt };
    return true;
  }

  /**
   * Until the warning falls due, or the next second of a warning; `null` until the server has said. Zero, and never
   * `null`, for a moment already here: it may have come since whoever asks last looked.
   */
  get untilNextMs(): number | null {
    const { left } = this;
    if (left === Infinity) return null;
    if (left === 0) return 0;
    // To the next whole second, so that the number shown steps evenly.
    if (this.isWarning) return left % 1000 || 1000;
    if (this.isDismissed) return left;
    return Math.max(0, left - this.warnMs);
  }
}
