import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BarChart } from "../../../src/charts";
import type { PlotContent } from "../../../src/charts/engine/canvas-plot";
import { JsonTable } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";

const drawn = vi.hoisted(() => ({ contents: [] as PlotContent[] }));

/** jsdom has no canvas: the drawings are only recorded. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    clear() {}
    draw(content: PlotContent) {
      drawn.contents.push(content);
    }
    destroy() {}
  },
}));

afterEach(cleanup);

describe("BarChart drawing", () => {
  it("is not made again when only the identity of the labels changes", () => {
    stubJsdomLayout();
    const table = new JsonTable({
      columns: [
        { name: "place", type: "utf8" },
        { name: "a", type: "float64" },
      ],
    });
    table.open();
    table.append([{ place: "north", a: 3 }]);
    table.close("complete");
    const chart = () => (
      <BarChart
        source={table}
        label="Places"
        category="place"
        series={[{ column: "a", label: "A" }]}
        references={[{ label: "Goal", value: 50 }]}
        layout="percent"
        labels={{ total: "Sum" }}
      />
    );
    const { rerender } = render(chart());

    rerender(chart());

    expect(drawn.contents).toHaveLength(1);
  });
});
