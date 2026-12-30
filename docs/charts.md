# Charts

Use this to draw rows as charts. Import `LineChart`, `AreaChart`, `BarChart`, `RangeChart`, `Histogram`, `ScatterChart`, `Heatmap`, `StateTimeline` and `Figure` from `@massivedatascope/loom-front/charts`.

See it in the playground: run `npm run playground` and open `#charts`.

- [A chart as an image](#a-chart-as-an-image)
- [A span of a chart](#a-span-of-a-chart)

The charts read the same `TabularSource` as the grid: a `JsonTable`, a `LiveTable` or a `ResultBuffer`. The columns to
draw are named; the rows are never copied into another shape by the product.

<!-- readme-charts-example:start -->

```tsx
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
```

<!-- readme-charts-example:end -->

This block is `tests/docs/readme-charts-example.tsx`, which its test runs.

| Component                | Draws                                            | Columns                                                     |
| ------------------------ | ------------------------------------------------ | ----------------------------------------------------------- |
| `LineChart`, `AreaChart` | Values over numbers, dates or instants           | `x`, `series`                                               |
| `BarChart`               | A group of bars per row, from zero               | `category`, `series`                                        |
| `RangeChart`             | A typical value between its extremes             | `x`, `typical`, `min`, `max`                                |
| `Heatmap`                | How much there is in each cell of two categories | `x`, `y`, `value`                                           |
| `StateTimeline`          | What state each thing was in over time           | `lane`, `start`, `end`, `state`, and the `states` there are |
| `Histogram`              | How the values of one column spread              | `value`, and `binCount` to fix the intervals                |
| `ScatterChart`           | A point per row, by two measures                 | `x`, `y`, and `group` to tell them apart                    |

- **What a person can do.** Point, touch or use the arrow keys to read each value, Enter to select, and "Show table"
  to see the same rows as a grid. Series also differ by dash, texture or shape, never by colour alone.
- **Selection.** `onSelect` gives the row of the source as it is numbered then, or the interval in a histogram. Pass it
  back as `selection` to mark it. Copy what you need from the row at once if the source is live: old rows leave it.
- **Nulls.** A null breaks a line and leaves out a bar or a point. A histogram says how many rows it could not count.
- **Many rows.** A line or a scatter chart draws the points its pixels can show, extremes and gaps included. Bars are
  not reduced: aggregate before drawing thousands of them.
- **Bars.** Every row is a bar group, in the order of the rows. A repeated category appears twice. `layout` is
  `"grouped"`, `"stacked"` or `"percent"`, and `orientation="horizontal"` leaves room for long names.
- **Rows that cannot be drawn.** A negative value in a stack, a minimum above its maximum, two rows for one cell or an
  end before its start is said on screen, and `onProblem` gets its row and column, never the value.
- **Texts and formats.** `labels` replaces any text, `formatNumber` and `formatTime` included.
- **Language and zone.** The detail, the announcement, the names along a category axis or a lane and "Show table"
  read as the source's cells do, so its `locale` and `timeZone` rule them (see [Locale-aware values](locale.md)).
  `formatNumber` and `formatTime` rule the numbers and instants of the axes, which are in UTC without them: give both
  the same zone.
- **Content Security Policy.** Charts work under a strict one, with Trusted Types and no inline script.

`Figure` shows one value with its name, its change and a small line of how it got there. The value and the change come
already formatted, and `tone` says whether the change is good or bad news: without it, it is not judged.

A `StateTimeline` ships no states: the product describes its own. It keeps no clock either, so a span with no end is
drawn up to the `now` it is given.

<!-- readme-timeline-example:start -->

```tsx
import { StateTimeline, type ChartState } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const jobs = new JsonTable({
  columns: [
    { name: "job", type: "utf8" },
    { name: "started_at", type: "timestamp" },
    { name: "ended_at", type: "timestamp" },
    { name: "status", type: "utf8" },
  ],
});
jobs.open();
jobs.append([
  { job: "extract", started_at: "2026-07-01T10:00:00Z", ended_at: "2026-07-01T10:20:00Z", status: "ok" },
  { job: "extract", started_at: "2026-07-01T10:30:00Z", ended_at: null, status: "running" },
]);
jobs.close("complete");

const STATES: readonly ChartState[] = [
  { value: "ok", label: "Succeeded", tone: "success", texture: "solid" },
  { value: "running", label: "Running", tone: "info", texture: "dots" },
];

export function Jobs({ now }: { readonly now: Date }) {
  return (
    <StateTimeline
      source={jobs}
      label="Jobs this morning"
      lane="job"
      start="started_at"
      end="ended_at"
      state="status"
      states={STATES}
      now={now}
    />
  );
}
```

<!-- readme-timeline-example:end -->

This block is `tests/docs/readme-timeline-example.tsx`, which its test runs.

## A chart as an image

Every chart drawn on a canvas takes a `ref`, and `toImage()` gives it as a PNG: its title, drawing, legend or scale,
reference values and notes, in the theme of that moment and at the screen's pixel ratio. Data that is partial or still
loading is said in the image as on screen. The focus, the detail, the selection and the table are left out. It answers
`null` while nothing is drawn, the drawing is of rows from before (the chart dims it), or the chart is hidden or has no
size. It rejects when the browser cannot encode the drawing. The library puts no button anywhere: that is the product's.
`Figure` has no canvas, so it gives no image.

<!-- readme-chart-image-example:start -->

```tsx
import { useRef } from "react";
import { BarChart, type ChartHandle } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const orders = new JsonTable({
  columns: [
    { name: "region", type: "utf8" },
    { name: "orders", type: "int64" },
  ],
});
orders.open();
orders.append([
  { region: "North", orders: 120 },
  { region: "South", orders: 87 },
]);
orders.close("complete");

export function Orders({ onImage }: { readonly onImage: (png: Blob) => void }) {
  const chart = useRef<ChartHandle>(null);
  const takeImage = async () => {
    const png = await chart.current?.toImage();
    if (png) onImage(png);
  };
  return (
    <>
      <BarChart
        ref={chart}
        source={orders}
        label="Orders by region"
        category="region"
        series={[{ column: "orders", label: "Orders" }]}
      />
      <button type="button" onClick={() => void takeImage()}>
        Save image
      </button>
    </>
  );
}
```

<!-- readme-chart-image-example:end -->

This block is `tests/docs/readme-chart-image-example.tsx`, which its test runs.

## A span of a chart

`LineChart`, `AreaChart` and `RangeChart` take a `span`, a stretch of x given in the values of the axis (milliseconds for
dates and instants), and draw it alone: points are reduced within it, so looking closer shows detail, lines are cut at
its edges and y stays as for all the rows. It is controlled: `onSpanChange` is told of what a person asks for, and of
`null` to show everything. Without it nothing changes the span, and the chart behaves as one without.

- **Mouse or pen.** Drag across the drawing; a move under 4 px is still a click, and Escape drops the drag. A finger
  does not drag: that gesture scrolls the page.
- **Keyboard.** From the point being read, Shift with Left, Right, Home or End extends a span, Enter shows it and
  Escape drops it.
- **Leaving.** With a span, a "Show all" button (`labels.showAll`) asks for `null`.

The keys walk the points of the span; the table still lists every row, and the image shows what is on screen. A span
with no points is said under the chart. `from` not below `to`, or an end that is not finite, is a `RangeError`. A
product that wants finer data from its server has the two values.

<!-- readme-chart-span-example:start -->

```tsx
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
```

<!-- readme-chart-span-example:end -->

This block is `tests/docs/readme-chart-span-example.tsx`, which its test runs.

## Words

What `labels` replaces, with its default and the chart that says it. A key that is a function is shown with a sample
call. Two more have no default: `formatTime`, and `table`, the words of the table of the same rows (the keys of
`ResultsGrid`).

The charts and `Figure`, `DEFAULT_CHART_LABELS`:

<!-- DEFAULT_CHART_LABELS:start -->

| Key                                       | Default                                                                                                    | Used by                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `roleDescription`                         | `chart`                                                                                                    | every chart                                                                     |
| `keyboardHint`                            | `Left and right arrows move along the points, up and down change series, Enter selects.`                   | `LineChart`, `AreaChart`, `RangeChart`, `BarChart`, `ScatterChart`, `Histogram` |
| `idle`                                    | `No data yet`                                                                                              | every chart                                                                     |
| `running`                                 | `Loading data`                                                                                             | every chart                                                                     |
| `empty`                                   | `There is no data to draw`                                                                                 | every chart                                                                     |
| `incomplete`                              | `Partial data: it ended early, the drawing is not the whole answer`                                        | every chart                                                                     |
| `truncated`                               | `Row limit reached: only the first rows are drawn`                                                         | every chart                                                                     |
| `overBudget`                              | `Memory limit reached: only the rows that fit are drawn`                                                   | every chart                                                                     |
| `failed`                                  | `Loading failed: the drawing, if any, is not the whole answer`                                             | every chart                                                                     |
| `cancelled`                               | `Cancelled: the drawing, if any, is not the whole answer`                                                  | every chart                                                                     |
| `showTable`                               | `Show table`                                                                                               | every chart                                                                     |
| `hideTable`                               | `Hide table`                                                                                               | every chart                                                                     |
| `legend`                                  | `Legend`                                                                                                   | charts with a legend                                                            |
| `count`                                   | `Count`                                                                                                    | `Histogram`                                                                     |
| `intervals`                               | `Intervals`                                                                                                | `Histogram`                                                                     |
| `interval(0, 10, false)`                  | `[0, 10)`                                                                                                  | `Histogram`, `Heatmap`                                                          |
| `excluded(2)`                             | `Rows left out, with no number to count: 2`                                                                | `Histogram`                                                                     |
| `references`                              | `Reference lines`                                                                                          | `LineChart`, `AreaChart`, `RangeChart`, `BarChart`                              |
| `better`                                  | `Better`                                                                                                   | `Figure`                                                                        |
| `worse`                                   | `Worse`                                                                                                    | `Figure`                                                                        |
| `typical`                                 | `Typical`                                                                                                  | `RangeChart`                                                                    |
| `range`                                   | `Range`                                                                                                    | `RangeChart`                                                                    |
| `rangeOf("1", "9")`                       | `1 – 9`                                                                                                    | `RangeChart`                                                                    |
| `invertedRange`                           | `minimum above maximum`                                                                                    | `RangeChart`                                                                    |
| `withRange(12, "1 – 9")`                  | `12, range 1 – 9`                                                                                          | `RangeChart`                                                                    |
| `invertedRows(2)`                         | `Rows with a minimum above the maximum, drawn with no range: 2`                                            | `RangeChart`                                                                    |
| `rangeInverted(2, "price")`               | `Row 2, column "price" holds a minimum above its maximum`                                                  | `RangeChart`                                                                    |
| `total`                                   | `Total`                                                                                                    | `BarChart`                                                                      |
| `refused`                                 | `These rows cannot be drawn`                                                                               | every chart                                                                     |
| `announceTotal("April: 4", 120)`          | `April: 4. Total: 120`                                                                                     | `BarChart`                                                                      |
| `formatShare(25)`                         | `25%`                                                                                                      | `BarChart`                                                                      |
| `withShare(12, "25%")`                    | `12 (25%)`                                                                                                 | `BarChart`                                                                      |
| `shareColumn("Sales")`                    | `Sales, share`                                                                                             | `BarChart`                                                                      |
| `negativeInStack(2, "price")`             | `Row 2, column "price" is negative, so the total of its bar would mislead`                                 | `BarChart`                                                                      |
| `totalTooLarge(2, "price")`               | `Row 2, column "price" makes the total of its bar too large to draw`                                       | `BarChart`                                                                      |
| `gridKeyboardHint`                        | `The four arrows move by cell, Home and End go to the ends of a row, Enter selects.`                       | `Heatmap`                                                                       |
| `scale`                                   | `Scale`                                                                                                    | `Heatmap`                                                                       |
| `noData`                                  | `No data`                                                                                                  | `Heatmap`, `StateTimeline`                                                      |
| `leftOutOfGrid(2)`                        | `Rows left out, with no place in the grid: 2`                                                              | `Heatmap`                                                                       |
| `repeatedCell(2, "price")`                | `Row 2, column "price" repeats a cell already given`                                                       | `Heatmap`                                                                       |
| `tooManyCells(2, "price")`                | `Row 2, column "price" makes more cells than can be drawn`                                                 | `Heatmap`                                                                       |
| `timelineKeyboardHint`                    | `Left and right arrows move along a lane, up and down to the nearest span of another lane, Enter selects.` | `StateTimeline`                                                                 |
| `startsAt`                                | `Start`                                                                                                    | `StateTimeline`                                                                 |
| `endsAt`                                  | `End`                                                                                                      | `StateTimeline`                                                                 |
| `duration`                                | `Duration`                                                                                                 | `StateTimeline`                                                                 |
| `stillRunning`                            | `Still running`                                                                                            | `StateTimeline`                                                                 |
| `formatDuration(90000)`                   | `1 min 30 s`                                                                                               | `StateTimeline`                                                                 |
| `spanOf("10:00", "10:02", "2 min")`       | `10:00 to 10:02, 2 min`                                                                                    | `StateTimeline`                                                                 |
| `endsBeforeStart(2, "price")`             | `Row 2, column "price" ends before it starts`                                                              | `StateTimeline`                                                                 |
| `endBeforeStartRows(2)`                   | `Rows that end before they start, not drawn: 2`                                                            | `StateTimeline`                                                                 |
| `timelineLeftOut(2)`                      | `Rows left out, with no lane or no start: 2`                                                               | `StateTimeline`                                                                 |
| `announce("Month", "April", "Sales", 12)` | `Month April. Sales: 12`                                                                                   | every chart                                                                     |
| `spanHint`                                | `Shift with Left, Right, Home or End marks a span, Enter shows it, Escape drops it.`                       | `LineChart`, `AreaChart`, `RangeChart`                                          |
| `showAll`                                 | `Show all`                                                                                                 | `LineChart`, `AreaChart`, `RangeChart`                                          |
| `emptySpan`                               | `No points in this span`                                                                                   | `LineChart`, `AreaChart`, `RangeChart`                                          |
| `announceSpan(0, 10)`                     | `From 0 to 10`                                                                                             | `LineChart`, `AreaChart`, `RangeChart`                                          |
| `formatNumber(12)`                        | `12`                                                                                                       | every chart                                                                     |

<!-- DEFAULT_CHART_LABELS:end -->
