import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core";
import type { JsonColumn, JsonRow } from "../../../src/data";
import { ResultsGrid } from "../../../src/grid";
import type { TabularSourceHarness } from "../../../src/testing/vitest";
import { stubJsdomLayout } from "../../support/jsdom-layout";
import { ArrowHarness, JsonHarness } from "../../support/tabular-harness";

beforeAll(stubJsdomLayout);
afterEach(cleanup);

const COLUMNS: readonly JsonColumn[] = [
  { name: "order_id", type: "int64", isNullable: false },
  { name: "amount", type: "decimal" },
  { name: "is_paid", type: "bool" },
];
const ROWS: readonly JsonRow[] = [
  { order_id: "9007199254740993", amount: "10.50", is_paid: true },
  { order_id: 2, amount: null, is_paid: false },
];

/** The grid's markup for `ROWS`, without the spelling of the types, which belongs to each format. */
function markupOf(harness: TabularSourceHarness): string {
  harness.open();
  harness.append(ROWS);
  harness.close("complete");
  const { container, unmount } = render(<ResultsGrid buffer={harness.source} status={{ kind: "complete" }} />);
  const markup = container.innerHTML.replace(/ (title|aria-description)="[^"]*"/g, "");
  unmount();
  return markup;
}

describe("ResultsGrid over any tabular source", () => {
  it("draws the same rows alike from JSON and from Arrow (SC-002)", () => {
    const fromJson = markupOf(new JsonHarness(COLUMNS));
    expect(fromJson).toContain("9007199254740993");
    expect(fromJson).toBe(markupOf(new ArrowHarness(COLUMNS)));
  });

  it("invites to load something while a JSON table has not started", () => {
    render(<ResultsGrid buffer={new JsonHarness(COLUMNS).source} status={{ kind: "idle" }} />);
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.getByText("No results yet")).toBeTruthy();
  });

  it.each([new JsonHarness(COLUMNS), new ArrowHarness(COLUMNS)])(
    "closes the detail of a cell when the same source opens another result (%#)",
    (harness) => {
      harness.open();
      harness.append(ROWS);
      render(<ResultsGrid buffer={harness.source} status={{ kind: "complete" }} />);
      fireEvent.doubleClick(screen.getByText("9007199254740993"));
      expect(screen.getByRole("dialog").textContent).toContain("9007199254740993");

      act(() => {
        harness.open();
        harness.append([{ order_id: 7, amount: "1.00", is_paid: true }]);
      });

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByText("7")).toBeTruthy();
    },
  );

  it("says that the source failed, and why, whatever the host believes", () => {
    const { source } = new JsonHarness(COLUMNS);
    source.open();
    source.append(ROWS);
    render(<ResultsGrid buffer={source} status={{ kind: "complete" }} />);

    act(() => source.fail(ApiError.fromClientFailure("request_failed", "the server stopped")));

    const status = screen.getByRole("status");
    expect(status.dataset.kind).toBe("failed");
    expect(status.textContent).toContain("the server stopped");
    expect(screen.getByText("9007199254740993")).toBeTruthy();
  });
});
