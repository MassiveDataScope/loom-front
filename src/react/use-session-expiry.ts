import { useSyncExternalStore } from "react";
import type { SessionExpiry, SessionExpirySnapshot } from "../session/index.js";

/**
 * The closing warning as it is now. The host owns the `SessionExpiry`: build one per session object, outside the
 * render, and `dispose()` it when that goes.
 */
export function useSessionExpiry(expiry: SessionExpiry): SessionExpirySnapshot {
  return useSyncExternalStore(expiry.subscribe, expiry.getSnapshot, expiry.getSnapshot);
}
