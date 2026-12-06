/** The class names given, skipping the empty ones: a component's own class and its consumer's `className`. */
export function classNames(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}
