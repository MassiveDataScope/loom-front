import { useState } from "react";
import { LineChart, type ChartSpan } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const queue = new JsonTable({
  columns: [
    { name: "minute", type: "int64" },
    { name: "waiting", type: "float64" },
  ],
});
queue.open();
queue.append(Array.from({ length: 60 }, (_, minute) => ({ minute, waiting: minute % 7 })));
queue.close("complete");

export function Queue() {
  const [span, setSpan] = useState<ChartSpan | null>(null);
  return (
    <>
      <LineChart
        source={queue}
        label="Jobs waiting by minute"
        x="minute"
        series={[{ column: "waiting", label: "Waiting" }]}
        span={span}
        onSpanChange={setSpan}
      />
      {span && (
        <p>
          Minutes {Math.ceil(span.from)} to {Math.floor(span.to)}
        </p>
      )}
    </>
  );
}
