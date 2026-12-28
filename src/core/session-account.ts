/** Who has signed in. It carries no credential. */
export interface SessionAccount {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly string[];
}
