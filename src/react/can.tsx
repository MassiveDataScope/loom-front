import type { ReactNode } from "react";
import type { SessionAccount } from "../core/session-account.js";

export interface CanProps {
  /** Who has signed in; without one, the fallback is shown. */
  readonly account: SessionAccount | undefined;
  /** One role, or several of which any one is enough. */
  readonly role: string | readonly string[];
  readonly fallback?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Shows its children to an account that holds the role. **It hides, it does not protect; the server decides**: whoever
 * is refused here can still send the request. Roles are compared as they are, with no hierarchy between them.
 */
export function Can({ account, role, fallback = null, children }: CanProps) {
  const roles = typeof role === "string" ? [role] : role;
  const isAllowed = account?.roles.some((held) => roles.includes(held)) ?? false;
  return <>{isAllowed ? children : fallback}</>;
}
