# Tables and listings

Use this to show a table or a listing that a server pages, orders and filters. Import `DataTable`, `BulkActions`, `Pagination`, `CursorPagination`, `FacetList` and `FilterTags` from `@massivedatascope/loom-front/ui`.

See it in the playground: run `npm run playground` and open `#listing`, then press "Listing screen".

`DataTable` (`ui`) draws a real `<table>` from columns declared as data, with rows or groups of rows. It is
controlled: the selection, the order, the page and the filters are the host's, and the rows stay as they are until
the host gives others.

<!-- readme-table-example:start -->

```tsx
import { useState } from "react";
import { DataTable, Pagination, type DataTableColumn, type TableSort } from "@massivedatascope/loom-front/ui";

interface Part {
  readonly id: string;
  readonly name: string;
  readonly stock: number;
}

const PARTS: readonly Part[] = [
  { id: "a", name: "Axle", stock: 4 },
  { id: "b", name: "Bolt", stock: 90 },
  { id: "c", name: "Cam", stock: 12 },
];
const LIMIT = 2;
const COLUMNS: readonly DataTableColumn<Part>[] = [
  { key: "name", header: "Part", cell: (part) => part.name, isRowHeader: true, isSortable: true },
  { key: "stock", header: "Stock", cell: (part) => part.stock, alignment: "end" },
];

export function Stock() {
  const [sort, setSort] = useState<TableSort>({ column: "name", direction: "ascending" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  // A server does this part: the table only asks for an order.
  const sorted = sort.direction === "ascending" ? PARTS : [...PARTS].reverse();

  return (
    <>
      <DataTable
        label="Parts"
        columns={COLUMNS}
        rows={sorted.slice((page - 1) * LIMIT, page * LIMIT)}
        rowKey={(part) => part.id}
        selection={{ selectedKey: selected, onSelect: (part) => setSelected(part.id) }}
        sorting={{ current: sort, onSort: setSort }}
      />
      <Pagination
        label="Pages of parts"
        page={page}
        limit={LIMIT}
        totalCount={PARTS.length}
        hasNext={page * LIMIT < PARTS.length}
        onChoose={setPage}
      />
    </>
  );
}
```

<!-- readme-table-example:end -->

- With `selection` (`{ selectedKey, onSelect, onOpen? }`) the table is a grid with one tab stop: arrows, Home and End
  move and select, Space selects, Enter and a double click open. `onSelect` says whether the pointer or the keyboard
  chose, to add a history entry or replace it. A click or a key born in a control inside a cell stays with that control.
- The row with the focus is the tab stop while it has it. If a redraw moves it or takes it away, the focus goes to the
  same row, or to the tab stop; it is never taken from another control.
- A sortable header without an order shows `⇅`; the sorted one shows `↑` or `↓`.
- The selected row is brought into view when the table arrives or the selection comes from outside. Give the frame a
  height with `className` and the header stays at its top, never over the row in use. `ref` gives `focusRow(key)`, to
  give the focus back after closing a panel. In a table with `checks` and no `selection` it focuses the row's checkbox,
  and returns `false` for a disabled or absent row.
- With `sorting` (`{ current, onSort }`) each column marked `isSortable` has a button in its header. A column's
  `className` goes on its header and cells, to hide it on a narrow screen. Keep `columns` and `rows` between draws and
  selecting redraws only two rows.
- With no row in `rows` or in any group, `empty` is shown in one cell over all the columns, under the headings of the
  empty groups. Give it only once the answer has arrived: the table cannot tell "none" from "still loading", so without
  it only the header and any group headings are drawn.
- `Pagination` shows "1–50 of 120" and the pages beside; `CursorPagination` goes back to the first page or on to the
  next. A control that leads nowhere stays focusable, marked `aria-disabled`. Numbers are formatted by
  `labels.range`.
- `FacetList` is one choice among several with optional counts, an option with none cannot be chosen. `FilterTags`
  shows the filters in force, each removable; a tag with `isIdle` says that it filters nothing.
- The pieces of navigation take `hrefOf`, to be links, or `onChoose`, to be buttons: exactly one of the two.
- A listing that reads from the server has to keep the last answer while the next one comes, or what had the focus
  leaves the screen with it.

## Checking several rows

`checks` (`{ keys, onChange, rowLabel, isDisabled?, labels? }`) adds a first column of checkboxes. It is apart from
`selection`, which stays the one current row: a table may have either or both. `BulkActions` is the bar above it, with
the count, your actions and a button that unchecks everything.

```tsx
const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());

<BulkActions count={keys.size} onClear={() => setKeys(new Set())}>
  <Button onClick={() => reserve(keys)}>Reserve</Button>
</BulkActions>
<DataTable
  label="Parts"
  columns={COLUMNS}
  rows={rows}
  rowKey={(part) => part.id}
  checks={{ keys, onChange: setKeys, rowLabel: (part) => `Select ${part.name}` }}
/>
```

- `rowLabel(row)` is the whole accessible name of a row's checkbox. A click anywhere in its cell checks the row, and
  does not select it.
- Without `selection` the table stays a plain table: each checkbox is a tab stop. With it, the row is the tab stop:
  Space checks or unchecks it, once however long it is held, and Enter opens it, or selects it when nothing opens.
- The header's checkbox is about the rows of the page that can be checked: it checks them all, or unchecks them when
  they all were, and it is mixed when only some are. With none to check it is disabled.
- `onChange` always gives a new `Set`. Keys of rows that are not on the page, and of disabled rows, are kept: clear
  them when you change page if they should not last.
- `BulkActions` stays with `count` 0, its actions hidden in place, so that checking the first row does not move the
  table; keep the sentences of `labels.count` about as long as each other, or a narrow bar may wrap differently. When the count reaches 0 and the focus was on one of them, it goes to the bar. It never moves a focus that
  is elsewhere: after a `ConfirmDialog` whose button is gone, give it back with `focusRow(key)`, or to something
  that stays when that row may be gone or can no longer be checked.
- A checked row has its own ground (`--nt-color-row-checked`); the selected one keeps the selection's.

## A whole listing screen

A read with its progress and errors, a filter, checked rows, an action on them that asks first, a notice and the focus
given back. The `ApiError` of a refused reservation stays in the dialog, and `NoticeRegion` (once, at the root of the
product) shows the notice.

<!-- readme-listing-example:start -->

```tsx
import type { NoticeCenter } from "@massivedatascope/loom-front/core";
import { QueryView, useCommand, useRead, type Read } from "@massivedatascope/loom-front/query";
import {
  BulkActions,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorNotice,
  FacetList,
  FilterTags,
  type DataTableColumn,
  type FacetOption,
} from "@massivedatascope/loom-front/ui";
import { useEffect, useRef, useState, type RefObject } from "react";

interface Part {
  readonly id: string;
  readonly name: string;
  readonly stock: number;
}

export interface PartsPage {
  readonly parts: readonly Part[];
  readonly materials: readonly FacetOption[];
}

export interface PartsListingProps {
  /** A read of the parts of one material, or of all of them. */
  partsOf(material: string | null): Read<PartsPage>;
  reserve(ids: readonly string[]): Promise<void>;
  readonly notices: NoticeCenter;
}

const COLUMNS: readonly DataTableColumn<Part>[] = [
  { key: "name", header: "Part", cell: (part) => part.name, isRowHeader: true },
  { key: "stock", header: "Stock", cell: (part) => part.stock, alignment: "end" },
];

export function PartsListing({ partsOf, reserve, notices }: PartsListingProps) {
  const [material, setMaterial] = useState<string | null>(null);
  const query = useRead(partsOf(material), { keepsPrevious: true });
  return (
    <QueryView query={query}>
      {({ parts, materials }) => (
        <div className="listing">
          <FacetList
            label="Material"
            all={{ label: "All materials" }}
            options={materials}
            selected={material}
            onChoose={setMaterial}
          />
          <div>
            <FilterTags
              label="Filters in force"
              tags={materials.filter(({ key }) => key === material).map(({ key, label }) => ({ key, name: label }))}
              onChoose={() => setMaterial(null)}
            />
            <ReservableParts parts={parts} reserve={reserve} notices={notices} />
          </div>
        </div>
      )}
    </QueryView>
  );
}

type ReservablePartsProps = Pick<PartsListingProps, "reserve" | "notices"> & Pick<PartsPage, "parts">;

function ReservableParts({ parts, reserve, notices }: ReservablePartsProps) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const region = useRef<HTMLElement>(null);
  const reservation = useReservation(region, reserve, notices, () => setKeys(new Set()));
  return (
    <section ref={region} tabIndex={-1} aria-label="Parts to reserve">
      <BulkActions count={keys.size} onClear={() => setKeys(new Set())}>
        <Button variant="primary" onClick={reservation.ask}>
          Reserve
        </Button>
      </BulkActions>
      <DataTable
        label="Parts"
        columns={COLUMNS}
        rows={parts}
        rowKey={(part) => part.id}
        checks={{
          keys,
          onChange: setKeys,
          rowLabel: (part) => `Select ${part.name}`,
          isDisabled: (part) => part.stock === 0,
        }}
      />
      <ConfirmDialog
        isOpen={reservation.isAsked}
        title={`Reserve ${keys.size} parts?`}
        confirmLabel="Yes, reserve"
        isBusy={reservation.isSending}
        onConfirm={() => reservation.send([...keys])}
        onCancel={reservation.cancel}
      >
        {reservation.failure ? <ErrorNotice error={reservation.failure} /> : null}
      </ConfirmDialog>
    </section>
  );
}

/** Asks, sends, says how it went and gives the focus back to the listing. */
function useReservation(
  region: RefObject<HTMLElement | null>,
  reserve: PartsListingProps["reserve"],
  notices: NoticeCenter,
  onDone: () => void,
) {
  const isFocusDue = useRef(false);
  const [isAsked, setIsAsked] = useState(false);
  const command = useCommand({
    send: async (ids: readonly string[]) => {
      await reserve(ids);
      notices.notify({ tone: "success", title: "Parts reserved" });
      isFocusDue.current = true;
      onDone();
      setIsAsked(false);
    },
    refreshes: [["parts"]],
  });
  // The button that opened the dialog is hidden once nothing is checked, and the rows are about to be read again: the
  // focus goes to what stays.
  useEffect(() => {
    if (isAsked || !isFocusDue.current) return;
    region.current?.focus();
    isFocusDue.current = false;
  }, [isAsked, region]);
  return {
    isAsked,
    isSending: command.state.status === "sending",
    failure: command.state.status === "failed" ? command.state.error : undefined,
    send: command.send,
    ask: () => {
      command.reset();
      setIsAsked(true);
    },
    cancel: () => setIsAsked(false),
  };
}
```

<!-- readme-listing-example:end -->

`FacetList` is a column of choices: give it one beside the table, and stack them on a narrow screen.

```css
.listing {
  display: grid;
  grid-template-columns: 14rem minmax(0, 1fr);
  gap: var(--nt-space-4);
  align-items: start;
}

@media (max-width: 40rem) {
  .listing {
    grid-template-columns: minmax(0, 1fr);
  }
}
```

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

The checkboxes of `DataTable`, `DEFAULT_TABLE_CHECKS_LABELS`:

<!-- DEFAULT_TABLE_CHECKS_LABELS:start -->

| Key   | Default                        |
| ----- | ------------------------------ |
| `all` | `Select all rows on this page` |

<!-- DEFAULT_TABLE_CHECKS_LABELS:end -->

`BulkActions`, `DEFAULT_BULK_ACTIONS_LABELS`:

<!-- DEFAULT_BULK_ACTIONS_LABELS:start -->

| Key        | Default           |
| ---------- | ----------------- |
| `group`    | `Selected rows`   |
| `count(3)` | `3 selected`      |
| `clear`    | `Clear selection` |

<!-- DEFAULT_BULK_ACTIONS_LABELS:end -->

`Pagination`, `DEFAULT_PAGINATION_LABELS`:

<!-- DEFAULT_PAGINATION_LABELS:start -->

| Key                 | Default       |
| ------------------- | ------------- |
| `previous`          | `Previous`    |
| `next`              | `Next`        |
| `range(1, 50, 120)` | `1–50 of 120` |

<!-- DEFAULT_PAGINATION_LABELS:end -->

`CursorPagination`, `DEFAULT_CURSOR_PAGINATION_LABELS`:

<!-- DEFAULT_CURSOR_PAGINATION_LABELS:start -->

| Key     | Default      |
| ------- | ------------ |
| `first` | `First page` |
| `next`  | `Next`       |

<!-- DEFAULT_CURSOR_PAGINATION_LABELS:end -->

`FilterTags`, `DEFAULT_FILTER_TAGS_LABELS`:

<!-- DEFAULT_FILTER_TAGS_LABELS:start -->

| Key                  | Default           |
| -------------------- | ----------------- |
| `remove("list.csv")` | `Remove list.csv` |
| `idle`               | `Not filtering`   |

<!-- DEFAULT_FILTER_TAGS_LABELS:end -->
