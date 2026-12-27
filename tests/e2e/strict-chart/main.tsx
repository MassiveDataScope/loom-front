import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import { LineChart } from "../../../src/charts";
import { JsonTable } from "../../../src/data";

const table = new JsonTable({
  columns: [
    { name: "step", type: "int64" },
    { name: "a", type: "float64" },
    { name: "b", type: "float64" },
  ],
});
table.open();
table.append(Array.from({ length: 200 }, (_, step) => ({ step, a: step % 17, b: step === 50 ? null : step % 29 })));
table.close("complete");

createRoot(document.getElementById("root")!).render(
  <main>
    <h1>Strict chart</h1>
    <LineChart
      source={table}
      label="Readings"
      x="step"
      series={[
        { column: "a", label: "<img src=x onerror=alert(1)>" },
        { column: "b", label: "Beta" },
      ]}
      references={[{ label: "Goal", value: 12 }]}
    />
  </main>,
);
