import { QueryStore, QueryStoreProvider } from "../src/query";
import { Panel } from "../src/ui";
import { HistoryListing } from "./HistoryListing";
import { LampListing } from "./LampListing";
import page from "./playground.module.css";
import { ListingShelf } from "./ListingShelf";

const shelf = new ListingShelf();
const store = new QueryStore();

/** A whole listing screen: facets, tags, a grouped and sortable table and both kinds of pages, over `useRead`. */
export function ListingDemo() {
  return (
    <QueryStoreProvider store={store}>
      <div className={page.stack}>
        <Panel title="Lamps">
          <LampListing shelf={shelf} />
        </Panel>
        <Panel title="History">
          <HistoryListing shelf={shelf} />
        </Panel>
      </div>
    </QueryStoreProvider>
  );
}
