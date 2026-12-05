type JsonRecord = Readonly<Record<string, unknown>>;

const EMPTY: JsonRecord = Object.freeze({});
/** Keys that would reparent an object a consumer merges the entries into. */
const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Defensive reading of JSON the library did not produce, such as a server's error body.
 * Every reader answers `undefined` or an empty value for a missing key or an unexpected type; none throws.
 */
export class JsonBody {
  private constructor(private readonly record: JsonRecord) {}

  /** Wraps any parsed value; anything that is not a plain object reads as an empty object. */
  static from(value: unknown): JsonBody {
    return new JsonBody(JsonBody.isRecord(value) ? value : EMPTY);
  }

  /** A non-empty string, or `undefined`. */
  text(key: string): string | undefined {
    const value = this.own(key);
    return typeof value === "string" && value.length > 0 ? value : undefined;
  }

  /** A boolean, or `undefined`. */
  boolean(key: string): boolean | undefined {
    const value = this.own(key);
    return typeof value === "boolean" ? value : undefined;
  }

  /** A string or a number, as an entity id may be either; otherwise `undefined`. */
  stringOrNumber(key: string): string | number | undefined {
    const value = this.own(key);
    return typeof value === "string" || typeof value === "number" ? value : undefined;
  }

  /** The nested object under `key`, or an empty body. */
  object(key: string): JsonBody {
    return JsonBody.from(this.own(key));
  }

  /** The array under `key`, or an empty array. */
  array(key: string): readonly unknown[] {
    const value = this.own(key);
    return Array.isArray(value) ? value : [];
  }

  /** The non-empty strings of the array under `key`, or `undefined` when there are none. */
  texts(key: string): string[] | undefined {
    const texts = this.array(key).filter((value): value is string => typeof value === "string" && value.length > 0);
    return texts.length > 0 ? texts : undefined;
  }

  /**
   * Every own entry except `excluded`, as a new object. A key that would reparent the object (`__proto__`) is
   * dropped; the values are the parsed JSON as is.
   */
  entriesExcept(excluded: ReadonlySet<string>): Record<string, unknown> {
    const kept = this.keys().filter((key) => !excluded.has(key) && !PROTOTYPE_KEYS.has(key));
    return Object.fromEntries(kept.map((key) => [key, this.own(key)]));
  }

  /** The raw value under `key`, unchecked. */
  value(key: string): unknown {
    return this.own(key);
  }

  /** The object's own keys, in order. */
  keys(): string[] {
    return Object.keys(this.record);
  }

  /** Only the object's own keys: an inherited one (`constructor`, `toString`) is not in the body. */
  private own(key: string): unknown {
    return Object.hasOwn(this.record, key) ? this.record[key] : undefined;
  }

  private static isRecord(value: unknown): value is JsonRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
}
