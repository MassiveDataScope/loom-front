import { useState } from "react";
import { DEFAULT_QUERY_LABELS, QueryView } from "../src/query";
import {
  BulkActions,
  Button,
  DataTable,
  EmptyState,
  FacetList,
  FilterTags,
  Pagination,
  type DataTableColumn,
  type TableSort,
} from "../src/ui";
import styles from "./ListingDemo.module.css";
import page from "./playground.module.css";
import { FINISHES, type Lamp, type LampPage, type ListingShelf } from "./ListingShelf";
import { useLampSearch } from "./use-lamp-search";

const LAMP_COLUMNS: readonly DataTableColumn<Lamp>[] = [
  { key: "name", header: "Lamp", cell: (lamp) => lamp.name, isRowHeader: true, isSortable: true },
  { key: "finish", header: "Finish", cell: (lamp) => lamp.finish },
  { key: "height", header: "Height (cm)", cell: (lamp) => lamp.height, alignment: "end", isSortable: true },
  {
    key: "stock",
    header: "In stock",
    cell: (lamp) => lamp.stock,
    alignment: "end",
    className: styles.wideOnly,
  },
  {
    key: "sheet",
    header: "Sheet",
    cell: (lamp) => <a href={`#sheet-${lamp.id}`}>Sheet of {lamp.name}</a>,
    className: styles.wideOnly,
  },
];

interface FinishFacetsProps {
  readonly found: LampPage;
  readonly selected: string | null;
  readonly onChoose: (finish: string | null) => void;
}

function FinishFacets({ found, selected, onChoose }: FinishFacetsProps) {
  return (
    <FacetList
      label="Finish"
      all={{ label: "All finishes", count: found.allCount }}
      options={FINISHES.map((each) => ({ key: each, label: each, count: found.finishCounts[each] }))}
      selected={selected}
      onChoose={onChoose}
    />
  );
}

interface SearchWordsProps {
  readonly words: readonly string[];
  readonly known: readonly string[];
  readonly onRemove: (word: string) => void;
}

function SearchWords({ words, known, onRemove }: SearchWordsProps) {
  const tags = words.map((word) => ({ key: word, name: word, isIdle: !known.includes(word), mark: "#" }));
  return <FilterTags label="Search words" tags={tags} onChoose={onRemove} />;
}

interface LampTableProps {
  readonly found: LampPage;
  readonly sort: TableSort;
  readonly onSort: (sort: TableSort) => void;
}

/** The lamps of the page, with the one selected and the one opened. */
function LampTable({ found, sort, onSort }: LampTableProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<ReadonlySet<string>>(new Set());
  const [reserved, setReserved] = useState(0);
  const uncheckAll = () => setCheckedKeys(new Set());
  return (
    <>
      <BulkActions count={checkedKeys.size} onClear={uncheckAll}>
        <Button
          onClick={() => {
            setReserved(checkedKeys.size);
            uncheckAll();
          }}
        >
          Reserve
        </Button>
      </BulkActions>
      <DataTable
        label="Lamps"
        columns={LAMP_COLUMNS}
        groups={found.groups}
        rowKey={(lamp) => lamp.id}
        selection={{
          selectedKey: picked,
          onSelect: (lamp) => setPicked(lamp.id),
          onOpen: (lamp) => setOpened(lamp.name),
        }}
        checks={{
          keys: checkedKeys,
          onChange: setCheckedKeys,
          rowLabel: (lamp) => `Select ${lamp.name}`,
          isDisabled: (lamp) => lamp.stock < 3,
        }}
        sorting={{ current: sort, onSort }}
        empty={<EmptyState title="No lamps" />}
        className={styles.frame}
      />
      <p className={page.note}>{opened === null ? "Nothing opened." : `Opened ${opened}.`}</p>
      <p className={page.note}>{reserved === 0 ? "Nothing reserved." : `Reserved ${reserved}.`}</p>
    </>
  );
}

const LOADING_LAMPS = { ...DEFAULT_QUERY_LABELS, loading: "Loading lamps" };

/** The lamps, narrowed by facets and words, in a grouped and sortable table with numbered pages. */
export function LampListing({ shelf }: { readonly shelf: ListingShelf }) {
  const search = useLampSearch(shelf);
  return (
    <QueryView query={search.found} labels={LOADING_LAMPS}>
      {(found) => (
        <div className={styles.listing}>
          <FinishFacets found={found} selected={search.finish} onChoose={search.chooseFinish} />
          <div className={page.stack}>
            <SearchWords words={search.words} known={shelf.knownWords} onRemove={search.removeWord} />
            <LampTable found={found} sort={search.sort} onSort={search.setSort} />
            <Pagination
              label="Pages of lamps"
              page={search.page}
              limit={found.limit}
              totalCount={found.totalCount}
              hasNext={found.hasNext}
              hrefOf={(target) => `#page-${target}`}
            />
          </div>
        </div>
      )}
    </QueryView>
  );
}
