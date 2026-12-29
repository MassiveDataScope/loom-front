import { createContext, useContext, type ReactNode } from "react";
import type { QueryStore } from "./query-store.js";

const StoreContext = createContext<QueryStore | null>(null);

export function QueryStoreProvider({ store, children }: { readonly store: QueryStore; readonly children: ReactNode }) {
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useQueryStore(): QueryStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("Reading and sending need a QueryStoreProvider above them");
  return store;
}
