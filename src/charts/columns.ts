import type { DataColumn } from "../data/index.js";

const TIME_TYPE = /^(timestamp|date)/i;

/** @throws RangeError when no column has that name. */
export function columnIndexOf(columns: readonly DataColumn[], name: string): number {
  const index = columns.findIndex((column) => column.name === name);
  if (index < 0) throw new RangeError(`the source has no column "${name}"`);
  return index;
}

/** Whether the numbers of a column are instants. */
export function isTimeColumn({ type }: DataColumn): boolean {
  return TIME_TYPE.test(type);
}
