import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ListingDemo } from "../../../playground/ListingDemo";
import { DataTable, EmptyState, type DataTableColumn } from "../../../src/ui";
import "../../../src/ui/tokens.css";

const COLUMNS: readonly DataTableColumn<string>[] = [{ key: "name", header: "Name", cell: (name) => name }];

/** Rows that change while one has the focus, as a refresh would do: no control takes it away first. */
function ChangingRows() {
  const [change, setChange] = useState("none");
  useEffect(() => {
    const onChange = (event: Event) => setChange((event as CustomEvent<string>).detail);
    window.addEventListener("lab:rows", onChange);
    return () => window.removeEventListener("lab:rows", onChange);
  }, []);
  const names = change === "drop" ? ["One", "Two"] : ["One", "Two", "Three"];
  const isRegrouped = change === "regroup";
  return (
    <DataTable
      label="Changing rows"
      columns={COLUMNS}
      groups={[
        { key: "first", heading: "First", rows: isRegrouped ? names.slice(0, 2) : names },
        { key: "second", heading: "Second", rows: isRegrouped ? names.slice(2) : [] },
      ]}
      rowKey={(name) => name}
      selection={{ selectedKey: "Two", onSelect: () => performance.mark("lab:selected") }}
    />
  );
}

const WIDE_COLUMNS: readonly DataTableColumn<string>[] = [
  "Name of the lamp",
  "Family it belongs to",
  "Finish of the stand",
  "Height in centimetres",
  "Pieces on the shelf",
  "Sheet of the maker",
].map((header) => ({ key: header, header, cell: (name) => name }));

/** Tables whose answer brought no row, too wide for a phone. */
function EmptyTables() {
  const none = <EmptyState title="No parts found" description="Try other words." />;
  return (
    <>
      <DataTable label="No parts" columns={WIDE_COLUMNS} rows={[]} rowKey={(name) => name} empty={none} />
      <DataTable
        label="No parts to choose"
        columns={WIDE_COLUMNS}
        rows={[]}
        rowKey={(name) => name}
        selection={{ selectedKey: null, onSelect: () => undefined }}
        empty={none}
      />
    </>
  );
}

/** The playground's listing screen alone, to be built and served under a strict content security policy. */
const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Listing lab</h1>
      <ListingDemo />
      <ChangingRows />
      <EmptyTables />
    </main>
  </StrictMode>,
);
