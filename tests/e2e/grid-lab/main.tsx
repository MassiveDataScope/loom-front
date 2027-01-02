import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import { JsonTable, type JsonColumn } from "../../../src/data";
import { ResultsGrid } from "../../../src/grid";

const ROWS = 20_000;
const COLUMNS: readonly JsonColumn[] = Array.from({ length: 60 }, (_, index) => ({
  name: `column_${index}`,
  type: index % 3 === 0 ? "utf8" : "float64",
}));

const table = new JsonTable({ columns: COLUMNS });
table.open();
table.append(
  Array.from({ length: ROWS }, (_, row) =>
    Object.fromEntries(
      COLUMNS.map(({ name, type }, index) => [name, type === "utf8" ? `text ${row}` : 1 - row * index]),
    ),
  ),
);
table.close("complete");

document.documentElement.dir = location.hash === "#rtl" ? "rtl" : "ltr";

createRoot(document.getElementById("root")!).render(
  <main style={{ blockSize: 900 }}>
    <ResultsGrid buffer={table} status={{ kind: "complete" }} />
  </main>,
);
