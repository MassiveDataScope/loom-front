/** The words of the sign-in error. None of them may say which part of what was typed is wrong. */
export interface SignInErrorLabels {
  readonly rejected: string;
  /** @param minutes - The wait the server asks for, rounded up; absent when it gave none. */
  tooManyAttempts(minutes?: number): string;
  readonly unavailable: string;
  readonly offline: string;
}

export const DEFAULT_SIGN_IN_ERROR_LABELS: SignInErrorLabels = {
  rejected: "We could not sign you in. Check your details and try again.",
  tooManyAttempts: (minutes) => {
    const wait = minutes === undefined ? "a few minutes" : minutes === 1 ? "1 minute" : `${minutes} minutes`;
    return `Too many attempts. Wait ${wait} and try again.`;
  },
  unavailable: "Signing in is not available right now. Try again in a moment.",
  offline: "We could not reach the server. Check your connection and try again.",
};

/** The words of the refusal screen. A text for one reason or missing item is the product's, in `reasons`. */
export interface AccessDeniedLabels {
  readonly title: string;
  readonly message: string;
  /** Precedes the trace id, which support asks for. */
  readonly reference: string;
  readonly back: string;
}

export const DEFAULT_ACCESS_DENIED_LABELS: AccessDeniedLabels = {
  title: "You do not have permission",
  message: "Your account does not allow this. If you need it, ask for access.",
  reference: "Reference for support",
  back: "Go back",
};

export interface AccountMenuLabels {
  /** Stands for the name of an account that has none. */
  readonly account: string;
  readonly roles: string;
  /** What follows the first role when there are more. */
  moreRoles(count: number): string;
  readonly signOut: string;
  readonly signingOut: string;
}

export const DEFAULT_ACCOUNT_MENU_LABELS: AccountMenuLabels = {
  account: "Account",
  roles: "Roles",
  moreRoles: (count) => `+${count}`,
  signOut: "Sign out",
  signingOut: "Signing out…",
};

export interface SessionExpiryLabels {
  readonly title: string;
  /** Why to stay, when the session can be extended. */
  readonly extendable: string;
  /** What to do when the session has reached its maximum length. */
  readonly ending: string;
  minutes(count: number): string;
  seconds(count: number): string;
  /** @param duration - What `minutes` or `seconds` gave. */
  timeLeft(duration: string): string;
  readonly closingNow: string;
  readonly stay: string;
  readonly extending: string;
  /** Closes the warning of a session that cannot be extended, to go and save. */
  readonly dismiss: string;
  readonly signOut: string;
}

export const DEFAULT_SESSION_EXPIRY_LABELS: SessionExpiryLabels = {
  title: "Your session is about to close",
  extendable: "Stay signed in to carry on where you are.",
  ending: "It has reached its maximum length. Save your work, then sign in again.",
  minutes: (count) => (count === 1 ? "1 minute" : `${count} minutes`),
  seconds: (count) => (count === 1 ? "1 second" : `${count} seconds`),
  timeLeft: (duration) => `Time left: ${duration}.`,
  closingNow: "It is closing now.",
  stay: "Stay signed in",
  extending: "Staying signed in…",
  dismiss: "Go back and save",
  signOut: "Sign out",
};
