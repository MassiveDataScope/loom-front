/**
 * Milliseconds that have gone by, sleeping included. The steady clock stops while a computer sleeps in some
 * browsers, and the wall clock can be set back: the larger step of the two is never short of the truth.
 */
export class AwakeClock {
  private total = 0;
  private wall = Date.now();
  private steady = performance.now();

  readonly now = (): number => {
    const wall = Date.now();
    const steady = performance.now();
    this.total += Math.max(wall - this.wall, steady - this.steady, 0);
    this.wall = wall;
    this.steady = steady;
    return this.total;
  };
}
