import { createRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import {
  AreaChart,
  LineChart,
  RangeChart,
  type ChartHandle,
  type ChartSelection,
  type ChartSpan,
} from "../../../src/charts";
import { JsonTable } from "../../../src/data";
import { Button, Dialog } from "../../../src/ui";

/** Low for the first half and high for the second, so that what a picture shows tells which half it is of. */
const table = new JsonTable({
  columns: [
    { name: "step", type: "int64" },
    { name: "value", type: "float64" },
  ],
});
table.open();
table.append(Array.from({ length: 101 }, (_, step) => ({ step, value: step < 50 ? 10 : 90 })));
table.close("complete");

/** A ramp with a point every ten steps, so that the ends of a span fall between points. */
const ramp = new JsonTable({
  columns: [
    { name: "step", type: "int64" },
    { name: "value", type: "float64" },
    { name: "low", type: "float64" },
    { name: "high", type: "float64" },
  ],
});
ramp.open();
ramp.append(
  Array.from({ length: 11 }, (_, at) => ({ step: at * 10, value: at * 10, low: at * 10 - 10, high: at * 10 + 10 })),
);
ramp.close("complete");

/** `#kind=area&span=25,75` draws that chart of the ramp with that span to begin with. */
const asked = new URLSearchParams(location.hash.slice(1));
const kind = asked.get("kind");
const [from, to] = (asked.get("span") ?? "").split(",").map(Number);
const firstSpan: ChartSpan | null = to === undefined ? null : { from: from!, to };

const chart = createRef<ChartHandle>();
Object.assign(window, { chart });

interface DrawnProps {
  readonly label: string;
  readonly span: ChartSpan | null;
  onSpanChange(span: ChartSpan | null): void;
  onSelect(selection: ChartSelection): void;
}

function Drawn(props: Readonly<DrawnProps>) {
  const common = { ...props, ref: chart, x: "step" };
  const series = [{ column: "value", label: "Value", color: 1 as const }];
  if (kind === "area") return <AreaChart {...common} source={ramp} series={series} />;
  if (kind === "range") return <RangeChart {...common} source={ramp} typical="value" min="low" max="high" />;
  return <LineChart {...common} source={kind === "ramp" ? ramp : table} series={series} />;
}

function Steps({ label }: Readonly<{ label: string }>) {
  const [span, setSpan] = useState(firstSpan);
  const [picked, setPicked] = useState<ChartSelection>();
  return (
    <>
      <Drawn label={label} span={span} onSpanChange={setSpan} onSelect={setPicked} />
      <p>Span: {span ? `${span.from.toFixed(0)} to ${span.to.toFixed(0)}` : "all"}</p>
      <p>Picked: {picked?.kind === "row" ? picked.row : "nothing"}</p>
    </>
  );
}

function Lab() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <main>
      <h1>A span of a chart</h1>
      {isOpen ? null : <Steps label="Steps" />}
      <Button onClick={() => setIsOpen(true)}>Open dialog</Button>
      <Dialog open={isOpen} titleId="title" onClose={() => setIsOpen(false)}>
        <h2 id="title">Steps in a dialog</h2>
        <div style={{ inlineSize: 600 }}>
          <Steps label="Steps in a dialog" />
        </div>
      </Dialog>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Lab />);
