import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { ErrorBoundary } from "../../../src/ui";

/** What the child throws on its next drawing; `null` draws. */
const failing: { with: unknown } = { with: null };

function Child() {
  if (failing.with !== null) throw failing.with;
  return <p>content</p>;
}

beforeEach(() => {
  failing.with = null;
  // React writes every caught error to the console.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ErrorBoundary", () => {
  const secret = new Error("token abc123 at db.internal");
  const alert = () => screen.getByRole("alert");

  it("shows its children while nothing fails", () => {
    render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    expect(screen.getByText("content")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("alerts with its own words and never the unexpected error's message or stack", () => {
    failing.with = secret;
    const view = render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    expect(alert().textContent).toContain("Something went wrong");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(view.container.innerHTML).not.toMatch(/abc123|db\.internal|ErrorBoundary\.test/);
    expect(view.container.querySelector("code")).toBeNull();
  });

  it("leads with the error icon, which assistive technology does not read", () => {
    failing.with = secret;

    render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );

    expect(alert().firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows and reports the trace id of an ApiError, not its message", () => {
    failing.with = new ApiError({ status: 500, code: "http_500", message: "internal detail", traceId: "4f1c-9a" });
    const onError = vi.fn();
    render(
      <ErrorBoundary onError={onError}>
        <Child />
      </ErrorBoundary>,
    );
    expect(screen.getByText("4f1c-9a").closest("p")?.textContent).toBe("Reference for support: 4f1c-9a");
    expect(alert().textContent).not.toContain("internal detail");
    expect(onError).toHaveBeenCalledWith(failing.with, {
      componentStack: expect.stringContaining("Child") as string,
      traceId: "4f1c-9a",
    });
  });

  it("reads the trace id of a subclass of ApiError, which has a name of its own", () => {
    failing.with = Object.assign(new ApiError({ status: 0, code: "stream_error", message: "x", traceId: "sub-1" }), {
      name: "ArrowStreamTruncatedError",
    });
    render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    expect(screen.getByText("sub-1")).toBeTruthy();
  });

  it("takes the host's words", () => {
    failing.with = secret;
    render(
      <ErrorBoundary labels={{ title: "Algo ha fallado", retry: "Reintentar" }}>
        <Child />
      </ErrorBoundary>,
    );
    expect(alert().textContent).toContain("Algo ha fallado");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("reports once per failure, in StrictMode too, and again when a retry fails again", () => {
    failing.with = secret;
    const onError = vi.fn();
    render(
      <StrictMode>
        <ErrorBoundary onError={onError}>
          <Child />
        </ErrorBoundary>
      </StrictMode>,
    );
    expect(onError).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(alert()).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("shows the children again on retry", () => {
    failing.with = secret;
    render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    failing.with = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("content")).toBeTruthy();
  });

  it("still shows the fallback when onError throws, and reports that failure", () => {
    const reportError = vi.fn();
    vi.stubGlobal("reportError", reportError);
    const broken = new Error("reporter is down");
    failing.with = secret;
    render(
      <ErrorBoundary
        onError={() => {
          throw broken;
        }}
      >
        <Child />
      </ErrorBoundary>,
    );
    expect(alert()).toBeTruthy();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(broken);
  });

  it("shows the children again when resetKey changes, and only then", () => {
    failing.with = secret;
    const boundary = (resetKey: string) => (
      <ErrorBoundary resetKey={resetKey}>
        <Child />
      </ErrorBoundary>
    );
    const view = render(boundary("/a"));
    failing.with = null;
    view.rerender(boundary("/a"));
    expect(alert()).toBeTruthy();
    view.rerender(boundary("/b"));
    expect(screen.getByText("content")).toBeTruthy();
  });

  it("does not loop when the change of resetKey is what makes the child fail", () => {
    const onError = vi.fn();
    const boundary = (resetKey: number) => (
      <ErrorBoundary resetKey={resetKey} onError={onError}>
        <Child />
      </ErrorBoundary>
    );
    const view = render(boundary(1));
    failing.with = secret;
    view.rerender(boundary(2));
    expect(alert()).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
    view.rerender(boundary(3));
    expect(alert()).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("draws the host's fallback with the error and a retry", () => {
    failing.with = secret;
    render(
      <ErrorBoundary fallback={({ error, retry }) => <button onClick={retry}>{String(error === secret)}</button>}>
        <Child />
      </ErrorBoundary>,
    );
    failing.with = null;
    fireEvent.click(screen.getByRole("button", { name: "true" }));
    expect(screen.getByText("content")).toBeTruthy();
  });

  it.each([undefined, "a string", 0])("catches a thrown %s", (thrown) => {
    failing.with = thrown;
    render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    expect(alert()).toBeTruthy();
  });
});
