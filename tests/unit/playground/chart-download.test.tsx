// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartDownload } from "../../../playground/ChartDownload";

beforeEach(() => {
  vi.useFakeTimers();
  URL.createObjectURL = () => "blob:chart";
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the playground's image button", () => {
  it("leaves the file there for the browser to pick up, and frees it a minute later", async () => {
    const chart = { current: { toImage: () => Promise.resolve(new Blob(["png"])) } };
    render(<ChartDownload chart={chart} />);

    await act(async () => void fireEvent.click(screen.getByRole("button")));
    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:chart");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when the image could not be made", async () => {
    const chart = { current: { toImage: () => Promise.reject(new Error("no memory")) } };
    render(<ChartDownload chart={chart} />);

    await act(async () => void fireEvent.click(screen.getByRole("button")));

    expect(screen.getByRole("alert").textContent).toContain("no memory");
  });
});
