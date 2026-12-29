import { useRef } from "react";
import { DEFAULT_QUERY_LABELS, QueryView } from "../src/query";
import { Button, CursorPagination, DataTable, FacetList, type DataTableColumn, type DataTableHandle } from "../src/ui";
import styles from "./ListingDemo.module.css";
import page from "./playground.module.css";
import { ENTRY_KINDS, type Entry, type ListingShelf } from "./ListingShelf";
import { useHistory } from "./use-history";

const ENTRY_COLUMNS: readonly DataTableColumn<Entry>[] = [
  { key: "id", header: "No.", cell: (entry) => entry.id, alignment: "end" },
  { key: "kind", header: "What", cell: (entry) => entry.kind },
  { key: "lamp", header: "Lamp", cell: (entry) => entry.lamp, isRowHeader: true },
];

interface PickedEntryProps {
  readonly entry: Entry;
  readonly onClose: () => void;
}

function PickedEntry({ entry, onClose }: PickedEntryProps) {
  return (
    <div className={page.row}>
      <p className={page.note}>
        Entry {entry.id}: {entry.kind.toLowerCase()} {entry.lamp}
      </p>
      <Button onClick={onClose}>Close the entry</Button>
    </div>
  );
}

interface EntryTableProps {
  readonly entries: readonly Entry[];
  readonly picked: Entry | null;
  readonly onPick: (entry: Entry | null) => void;
}

/** The entries of the page and the selected one, whose row takes the focus back when it is closed. */
function EntryTable({ entries, picked, onPick }: EntryTableProps) {
  const table = useRef<DataTableHandle>(null);
  return (
    <>
      <DataTable
        ref={table}
        label="History"
        columns={ENTRY_COLUMNS}
        rows={entries}
        rowKey={(entry) => String(entry.id)}
        selection={{ selectedKey: picked ? String(picked.id) : null, onSelect: onPick }}
      />
      {picked ? (
        <PickedEntry
          entry={picked}
          onClose={() => {
            onPick(null);
            table.current?.focusRow(String(picked.id));
          }}
        />
      ) : null}
    </>
  );
}

const LOADING_HISTORY = { ...DEFAULT_QUERY_LABELS, loading: "Loading history" };

/** What happened to the lamps, narrowed by a facet of buttons, with pages by cursor. */
export function HistoryListing({ shelf }: { readonly shelf: ListingShelf }) {
  const history = useHistory(shelf);
  return (
    <QueryView query={history.found} labels={LOADING_HISTORY}>
      {(found) => (
        <div className={styles.listing}>
          <FacetList
            label="What happened"
            all={{ label: "Everything" }}
            options={ENTRY_KINDS.map((each) => ({ key: each, label: each }))}
            selected={history.kind}
            onChoose={history.chooseKind}
          />
          <div className={page.stack}>
            <EntryTable entries={found.entries} picked={history.picked} onPick={history.setPicked} />
            <CursorPagination
              label="Pages of history"
              isFirstPage={history.after === null}
              nextCursor={found.nextCursor}
              labels={{ first: "Latest", next: "Older" }}
              onChoose={history.setAfter}
            />
          </div>
        </div>
      )}
    </QueryView>
  );
}
