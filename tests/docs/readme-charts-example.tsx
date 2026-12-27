import { useState } from "react";
import { LineChart, type RowSelection } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const latency = new JsonTable({
  columns: [
    { name: "hour", type: "timestamp" },
    { name: "api", type: "float64" },
    { name: "worker", type: "float64" },
  ],
});
latency.open();
latency.append([
  { hour: "2026-07-01T10:00:00Z", api: 120.5, worker: 80 },
  { hour: "2026-07-01T11:00:00Z", api: 157.9, worker: null },
  { hour: "2026-07-01T12:00:00Z", api: 141, worker: 86.2 },
]);
latency.close("complete");

export function Latency() {
  const [picked, setPicked] = useState<RowSelection>();
  return (
    <>
      <LineChart
        source={latency}
        label="Response time by hour"
        x="hour"
        series={[
          { column: "api", label: "API" },
          { column: "worker", label: "Worker" },
        ]}
        references={[{ label: "Target", value: 150 }]}
        onSelect={setPicked}
        {...(picked && { selection: picked })}
      />
      {picked && <p>Picked: {latency.cell(picked.row, 0).fullText()}</p>}
    </>
  );
}
