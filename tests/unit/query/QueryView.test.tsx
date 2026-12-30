import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { DEFAULT_QUERY_LABELS, QueryView, type ReadState } from "../../../src/query";

afterEach(cleanup);

const view = (state: ReadState<string>, retry = vi.fn()) =>
  render(<QueryView query={{ state, retry }}>{(value) => <p>value {value}</p>}</QueryView>);

const failed = (error: ApiError) => ({ status: "failed", error }) as const;

describe("QueryView", () => {
  it("shows progress while loading", () => {
    view({ status: "loading" });
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toBe(DEFAULT_QUERY_LABELS.loading);
  });

  it("keeps its other words when the host gives only one", () => {
    render(
      <QueryView
        query={{ state: failed(ApiError.fromLoomBody(404, undefined)), retry: vi.fn() }}
        labels={{ loading: "Cargando" }}
      >
        {() => null}
      </QueryView>,
    );
    expect(screen.getByText(DEFAULT_QUERY_LABELS.notFound)).toBeTruthy();
  });

  it("shows the content", () => {
    view({ status: "ready", value: "one", isPrevious: false, isRefreshing: false });
    expect(screen.getByText("value one")).toBeTruthy();
  });

  it.each([
    ["a retryable failure", ApiError.fromLoomBody(503, undefined)],
    ["a server error", ApiError.fromLoomBody(500, undefined)],
    ["a server error that says it is not retryable", ApiError.fromLoomBody(502, { retryable: false })],
    ["a failure without an answer", ApiError.fromClientFailure("request_failed", "boom")],
  ])("offers to retry %s", (_, error) => {
    const retry = vi.fn();
    view(failed(error), retry);
    fireEvent.click(screen.getByRole("button", { name: DEFAULT_QUERY_LABELS.retry }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("offers no retry of a refusal", () => {
    view(failed(ApiError.fromLoomBody(403, undefined)));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says a 404 is not found, in the host's words or its own content", () => {
    const missing = failed(ApiError.fromLoomBody(404, undefined));
    const first = view(missing);
    expect(screen.getByText(DEFAULT_QUERY_LABELS.notFound)).toBeTruthy();
    first.unmount();
    render(
      <QueryView query={{ state: missing, retry: vi.fn() }} notFound={<p>no such bike</p>}>
        {() => null}
      </QueryView>,
    );
    expect(screen.getByText("no such bike")).toBeTruthy();
  });

  it("warns of a failed refresh without covering the content", () => {
    const refreshError = ApiError.fromNetworkFailure(null);
    view({ status: "ready", value: "one", isPrevious: false, isRefreshing: false, refreshError });
    expect(screen.getByRole("alert").textContent).toContain(DEFAULT_QUERY_LABELS.refreshFailed);
    expect(screen.getByText("value one")).toBeTruthy();
  });
});
