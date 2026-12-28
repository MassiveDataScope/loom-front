/**
 * The product's text for a key the server sent. Only own properties count: a key such as `constructor` or
 * `__proto__` must not find what every object inherits.
 */
export function ownText(texts: Readonly<Record<string, string>> | undefined, key: string): string | undefined {
  return texts && Object.hasOwn(texts, key) ? texts[key] : undefined;
}
