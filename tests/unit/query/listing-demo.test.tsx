import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HistoryListing } from "../../../playground/HistoryListing";
import { ListingShelf, type EntryPage } from "../../../playground/ListingShelf";
import { ApiError } from "../../../src/core";
import { QueryStore, QueryStoreProvider, type Read } from "../../../src/query";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A shelf whose older entries fail the first time they are asked for. */
class FlakyShelf extends ListingShelf {
  private hasFailed = false;

  override entries(kind: string | null, after: number | null): Read<EntryPage> {
    const read = super.entries(kind, after);
    return {
      ...read,
      load: async (context) => {
        if (after === null || this.hasFailed) return read.load(context);
        this.hasFailed = true;
        throw ApiError.fromClientFailure("request_failed", "Broken");
      },
    };
  }
}

describe("the history listing of the demo", () => {
  it("says a page failed, and brings the table back on retry", async () => {
    vi.useFakeTimers();
    render(
      <QueryStoreProvider store={new QueryStore()}>
        <HistoryListing shelf={new FlakyShelf()} />
      </QueryStoreProvider>,
    );
    await act(() => vi.runAllTimersAsync());

    fireEvent.click(screen.getByRole("button", { name: "Older" }));
    await act(() => vi.runAllTimersAsync());
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("grid")).toBeNull();

    // The hook hears of the new attempt in a microtask.
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    expect(screen.getByRole("grid", { name: "History" })).toBeTruthy();
    await act(() => vi.runAllTimersAsync());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("cell", { name: "9" })).toBeTruthy();
  });
});
