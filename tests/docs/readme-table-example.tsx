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
