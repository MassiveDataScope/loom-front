import { useState } from "react";
import type { Entry, ListingShelf } from "./ListingShelf";
import { useLastAnswer } from "./use-last-answer";

/** Which entries are shown, the one selected among them, and the answer for them. */
export function useHistory(shelf: ListingShelf) {
  const [kind, setKind] = useState<string | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [picked, setPicked] = useState<Entry | null>(null);
  const found = useLastAnswer(shelf.entries(kind, after));
  return {
    found,
    kind,
    after,
    setAfter,
    picked,
    setPicked,
    chooseKind: (chosen: string | null) => {
      setKind(chosen);
      setAfter(null);
      setPicked(null);
    },
  };
}
