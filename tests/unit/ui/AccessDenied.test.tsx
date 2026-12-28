import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiErrorInit } from "../../../src/core";
import { AccessDenied } from "../../../src/ui";

afterEach(cleanup);

const GENERAL = "Your account does not allow this. If you need it, ask for access.";

const forbidden = (init: Partial<ApiErrorInit> = {}) =>
  new ApiError({ status: 403, code: "forbidden_code", message: "role admin required", ...init });

describe("AccessDenied", () => {
  it("says there is no permission, with no heading, no alert and no landmark of its own", () => {
    const view = render(<AccessDenied error={forbidden()} />);
    expect(screen.getByText("You do not have permission")).toBeTruthy();
    expect(screen.getByText(GENERAL)).toBeTruthy();
    for (const role of ["heading", "alert", "status", "region", "button"]) expect(screen.queryByRole(role)).toBeNull();
    expect(view.container.textContent).not.toContain("Reference");
  });

  it("never shows the server's reason, missing items, message or code", () => {
    const view = render(
      <AccessDenied error={forbidden({ reason: "not_owner", missing: ["orders:write"] })} reasons={{ other: "x" }} />,
    );
    expect(view.container.innerHTML).not.toMatch(/not_owner|orders:write|admin|forbidden_code/);
    expect(screen.getByText(GENERAL)).toBeTruthy();
  });

  it("shows the product's text for the reason and for each missing item, each once", () => {
    render(
      <AccessDenied
        error={forbidden({ reason: "not_owner", missing: ["orders:write", "orders:edit", "unknown"] })}
        reasons={{
          not_owner: "Only the owner can.",
          "orders:write": "You cannot edit.",
          "orders:edit": "You cannot edit.",
        }}
      />,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Only the owner can.",
      "You cannot edit.",
    ]);
    expect(screen.queryByText(GENERAL)).toBeNull();
  });

  it("draws one text as a paragraph, not as a list of one", () => {
    render(<AccessDenied error={forbidden({ reason: "r" })} reasons={{ r: "Only the owner can." }} />);
    expect(screen.getByText("Only the owner can.").tagName).toBe("P");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it.each(["__proto__", "constructor", "toString", "hasOwnProperty"])(
    "does not take %s for one of the product's reasons",
    (reason) => {
      render(<AccessDenied error={forbidden({ reason, missing: [reason] })} reasons={{}} />);
      expect(screen.getByText(GENERAL)).toBeTruthy();
    },
  );

  it("shows the trace id to quote to support, the product's contact and a way back", () => {
    const onBack = vi.fn();
    render(
      <AccessDenied
        error={forbidden({ traceId: "4f1c-9a" })}
        contact={<a href="mailto:help@example.com">Ask the data team</a>}
        onBack={onBack}
      />,
    );
    expect(screen.getByText("4f1c-9a").closest("p")?.textContent).toBe("Reference for support: 4f1c-9a");
    expect(screen.getByRole("link", { name: "Ask the data team" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("is a heading only at the level asked for", () => {
    render(<AccessDenied error={forbidden()} headingLevel={1} labels={{ title: "Sin permiso" }} />);
    expect(screen.getByRole("heading", { level: 1, name: "Sin permiso" })).toBeTruthy();
  });
});
