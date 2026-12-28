import { useSyncExternalStore } from "react";
import type { Session, SessionSnapshot } from "../session/index.js";

/** The session as it is now, drawn again on every change. It neither starts nor ends it. */
export function useSession(session: Session): SessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
}
