import type { SignInFailure } from "../core/index.js";
import type { SignInErrorLabels } from "./session-labels.js";

const SECONDS_PER_MINUTE = 60;

/** What a person is told of a failed sign-in: of the failure it reads the kind and the wait, and nothing else. */
export class SignInMessage {
  constructor(
    private readonly failure: SignInFailure,
    private readonly labels: SignInErrorLabels,
  ) {}

  get text(): string {
    const { kind, retryAfterSeconds } = this.failure;
    switch (kind) {
      case "rejected":
        return this.labels.rejected;
      case "too_many_attempts":
        return this.labels.tooManyAttempts(
          retryAfterSeconds ? Math.ceil(retryAfterSeconds / SECONDS_PER_MINUTE) : undefined,
        );
      case "unavailable":
        return this.labels.unavailable;
      case "offline":
        return this.labels.offline;
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }
}
