import { JsonBody } from "./json-body.js";

/** One field that failed validation or a rule, with the server's message for it. */
export class Violation {
  constructor(
    readonly field: string,
    readonly message: string,
  ) {}

  /** The violations of a loom error body; entries without a field or a message are dropped. */
  static listFrom(value: unknown): Violation[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      const entry = JsonBody.from(item);
      const field = entry.text("field");
      const message = entry.text("message");
      return field && message ? [new Violation(field, message)] : [];
    });
  }
}
