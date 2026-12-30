import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, Violation } from "../../../src/core";
import { ErrorNotice } from "../../../src/ui";

afterEach(cleanup);

describe("ErrorNotice", () => {
  it("alerts with the message, the code, the trace id and the field violations of an ApiError", () => {
    const error = new ApiError({
      status: 422,
      code: "rule_violations",
      message: "Invalid request",
      traceId: "t-42",
      violations: [new Violation("sql", "too long")],
    });
    render(<ErrorNotice title="Query failed" error={error} />);

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Query failed")).toBeTruthy();
    expect(within(alert).getByText("Invalid request")).toBeTruthy();
    expect(alert.textContent).toContain("rule_violations");
    expect(alert.textContent).toContain("t-42");
    expect(within(alert).getByText("sql")).toBeTruthy();
    expect(within(alert).getByText("too long")).toBeTruthy();
  });

  it("lists a violation the server repeats as many times as it sends it, without complaint", () => {
    const complaints = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const twice = [new Violation("sql", "too long"), new Violation("sql", "too long")];
    render(<ErrorNotice error={new ApiError({ status: 422, code: "c", message: "m", violations: twice })} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(complaints).not.toHaveBeenCalled();
    complaints.mockRestore();
  });

  it("shows no trace id and no list when the error has none", () => {
    render(<ErrorNotice error={ApiError.fromClientFailure("over_budget", "Too big")} />);
    const alert = screen.getByRole("alert");
    expect(within(alert).queryByRole("list")).toBeNull();
    expect(alert.querySelectorAll("code")).toHaveLength(1);
  });

  it("leads with the error icon, which assistive technology does not read", () => {
    render(<ErrorNotice error={ApiError.fromClientFailure("over_budget", "Too big")} />);

    expect(screen.getByRole("alert").firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it("offers a retry action only when one is provided", () => {
    const error = new ApiError({ status: 503, code: "capacity", message: "Busy" });
    const onRetry = vi.fn();
    const view = render(<ErrorNotice error={error} />);
    expect(screen.queryByRole("button")).toBeNull();

    view.rerender(<ErrorNotice error={error} onRetry={onRetry} retryLabel="Reintentar" />);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
