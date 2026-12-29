/**
 * The item a key moves to in a menu: the arrows go round both ends, Home and End to them, and a letter to the next
 * item that starts with it.
 *
 * @param current - The index of the item that has the focus.
 * @returns `undefined` for a key that moves nowhere.
 */
export function menuIndexAfter(key: string, current: number, labels: readonly string[]): number | undefined {
  const count = labels.length;
  if (count === 0) return undefined;
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key.length !== 1 || key === " ") return undefined;
  const letter = key.toLocaleLowerCase();
  const fromNext = labels.map((_, offset) => (current + 1 + offset) % count);
  return fromNext.find((index) => labels[index]?.toLocaleLowerCase().startsWith(letter));
}
