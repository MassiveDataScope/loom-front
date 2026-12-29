// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Can } from "../../../src/react";

afterEach(cleanup);

const ANA = { id: "1", name: "Ana", roles: ["editor", "auditor"] };

describe("Can", () => {
  it.each([
    ["a role held", "editor", "allowed"],
    ["one of several", ["admin", "auditor"], "allowed"],
    ["a role not held", "admin", "denied"],
    ["none of several", ["admin", "owner"], "denied"],
    ["no role at all", [], "denied"],
    ["a role that only starts the same", "edit", "denied"],
  ])("with %s", (_, role, shown) => {
    const { container } = render(
      <Can account={ANA} role={role} fallback="denied">
        allowed
      </Can>,
    );
    expect(container.textContent).toBe(shown);
  });

  it("shows the fallback without an account", () => {
    const { container } = render(
      <Can account={undefined} role="editor" fallback={<p>Sign in</p>}>
        allowed
      </Can>,
    );
    expect(container.innerHTML).toBe("<p>Sign in</p>");
  });

  it("shows nothing when refused without a fallback", () => {
    const { container } = render(
      <Can account={ANA} role="admin">
        allowed
      </Can>,
    );
    expect(container.innerHTML).toBe("");
  });
});
