import { useState, useSyncExternalStore } from "react";
import { useRead } from "../src/query";
import type { TableSort } from "../src/ui";
import { TALL, type ListingShelf } from "./ListingShelf";

const PAGE_HASH = /^#page-(\d+)$/;

/** The page is in the address, so that the pages are links. */
function usePageInTheAddress(): number {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener("hashchange", changed);
      return () => window.removeEventListener("hashchange", changed);
    },
    () => Number(PAGE_HASH.exec(window.location.hash)?.[1] ?? 1),
  );
}

/** What the lamps are narrowed and ordered by, and the answer to it; narrowing starts over at the first page. */
export function useLampSearch(shelf: ListingShelf) {
  const [finish, setFinish] = useState<string | null>(null);
  const [words, setWords] = useState<readonly string[]>([TALL, "vintage"]);
  const [sort, setSort] = useState<TableSort>({ column: "name", direction: "ascending" });
  const page = usePageInTheAddress();
  const found = useRead(shelf.page({ finish, words, sort, page }), { keepsPrevious: true });
  const toFirstPage = () => {
    window.location.hash = "page-1";
  };
  return {
    found,
    finish,
    words,
    sort,
    setSort,
    page,
    chooseFinish: (chosen: string | null) => {
      setFinish(chosen);
      toFirstPage();
    },
    removeWord: (removed: string) => {
      setWords(words.filter((word) => word !== removed));
      toFirstPage();
    },
  };
}
