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
  give the focus back after closing a panel.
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

`checked` (`{ keys, onChange, rowLabel, isDisabled?, labels? }`) adds a first column of checkboxes. It is apart from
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
  checked={{ keys, onChange: setKeys, rowLabel: (part) => `Select ${part.name}` }}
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
  is elsewhere: after a `ConfirmDialog` whose button is gone, give it back with `focusRow(key)`.
- A checked row has its own ground (`--nt-color-row-checked`); the selected one keeps the selection's.
