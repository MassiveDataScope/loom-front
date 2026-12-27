import { STEP_UP_CODE } from "./api-error.js";
import { JsonBody } from "./json-body.js";

const REFUSED_CREDENTIAL = "invalid_token";
const STEP_UP_ERROR = "insufficient_user_authentication";
const BEARER_SCHEME = "bearer";
const SECONDS = /^\d{1,9}$/;
const PUNCTUATION = new Set([",", "="]);
const BLANK = new Set([" ", "\t"]);
const ENDS_A_TOKEN = new Set([",", "=", '"', " ", "\t"]);

interface Lexeme {
  readonly kind: "token" | "quoted" | "," | "=";
  readonly text: string;
}

interface AuthParameter {
  readonly name: string;
  readonly value: string;
}

/**
 * The `auth-param`s of the Bearer challenges in one `WWW-Authenticate` value (RFC 9110 §11.6.1). It scans once,
 * with no backtracking, so a hostile header costs time in proportion to its length; an unterminated quoted string
 * discards what follows it.
 */
class AuthenticateHeader {
  private position = 0;

  constructor(private readonly value: string) {}

  bearerParameters(): AuthParameter[] {
    const lexemes = this.lexemes();
    const found: AuthParameter[] = [];
    let isBearer = false;
    let startsChallenge = true;
    for (let index = 0; index < lexemes.length; index++) {
      const lexeme = lexemes[index]!;
      if (lexeme.kind === ",") {
        startsChallenge = true;
        continue;
      }
      const value = lexemes[index + 2];
      const isName = lexeme.kind === "token" && lexemes[index + 1]?.kind === "=";
      if (isName && (value?.kind === "token" || value?.kind === "quoted")) {
        if (isBearer) found.push({ name: lexeme.text.toLowerCase(), value: value.text });
        index += 2;
      } else if (startsChallenge && lexeme.kind === "token") {
        isBearer = lexeme.text.toLowerCase() === BEARER_SCHEME;
      }
      startsChallenge = false;
    }
    return found;
  }

  private lexemes(): Lexeme[] {
    const lexemes: Lexeme[] = [];
    while (this.position < this.value.length) {
      const character = this.value[this.position]!;
      if (BLANK.has(character)) {
        this.position++;
      } else if (PUNCTUATION.has(character)) {
        lexemes.push({ kind: character as "," | "=", text: character });
        this.position++;
      } else if (character === '"') {
        const text = this.quotedString();
        if (text !== undefined) lexemes.push({ kind: "quoted", text });
      } else {
        lexemes.push({ kind: "token", text: this.token() });
      }
    }
    return lexemes;
  }

  private token(): string {
    const start = this.position;
    while (this.position < this.value.length && !ENDS_A_TOKEN.has(this.value[this.position]!)) this.position++;
    return this.value.slice(start, this.position);
  }

  private quotedString(): string | undefined {
    let text = "";
    for (this.position++; this.position < this.value.length; this.position++) {
      let character = this.value[this.position]!;
      if (character === '"') {
        this.position++;
        return text;
      }
      if (character === "\\") character = this.value[++this.position] ?? "";
      text += character;
    }
    return undefined;
  }
}

/** What a 401 asks of the caller, read from `WWW-Authenticate`. The server's description is never kept. */
export class AuthChallenge {
  /** The server refused the credential itself (`error="invalid_token"`), before running anything. */
  readonly isCredentialRefused: boolean;
  /** The person must confirm their identity (RFC 9470 step-up); the session is still good. */
  readonly isConfirmationRequired: boolean;
  /** How old the last authentication may be, when the server says. */
  readonly maxAgeSeconds?: number;
  /** The authentication context classes the server accepts; empty when it says none. */
  readonly acrValues: readonly string[];

  private constructor(parameters: readonly AuthParameter[], isStepUpCode: boolean) {
    const errors = new Set(parameters.filter(({ name }) => name === "error").map(({ value }) => value));
    const maxAge = parameters.find(({ name }) => name === "max_age")?.value;
    const acr = parameters.find(({ name }) => name === "acr_values")?.value;
    // Contradictory errors do not count as a refusal: a refusal lets a command be sent again.
    this.isCredentialRefused = errors.size === 1 && errors.has(REFUSED_CREDENTIAL);
    this.isConfirmationRequired = isStepUpCode || errors.has(STEP_UP_ERROR);
    this.maxAgeSeconds = maxAge !== undefined && SECONDS.test(maxAge) ? Number(maxAge) : undefined;
    this.acrValues = Object.freeze(acr?.split(" ").filter(Boolean) ?? []);
    Object.freeze(this);
  }

  /** Reads a `WWW-Authenticate` value, which may hold several challenges. Never throws. */
  static from(header: string): AuthChallenge {
    return new AuthChallenge(new AuthenticateHeader(header).bearerParameters(), false);
  }

  /**
   * The challenge of a 401, from its `WWW-Authenticate` header and its parsed body. The body's code alone asks to
   * confirm identity, for a header hidden by CORS.
   *
   * @returns `undefined` when neither says anything.
   */
  static fromUnauthorized(header: string | null, body: unknown): AuthChallenge | undefined {
    const isStepUpCode = JsonBody.from(body).object("detail").text("code") === STEP_UP_CODE;
    if (header === null && !isStepUpCode) return undefined;
    return new AuthChallenge(new AuthenticateHeader(header ?? "").bearerParameters(), isStepUpCode);
  }
}
