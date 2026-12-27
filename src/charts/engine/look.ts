/** How the marks of one series are drawn. */
export interface Look {
  readonly paint: string;
  readonly isForced: boolean;
  readonly lineWidth: number;
  x(value: number): number | Date;
  /** Whether x runs down the side. */
  readonly isHorizontal: boolean;
}
