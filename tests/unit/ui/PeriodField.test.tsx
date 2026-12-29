// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Violation } from "../../../src/core/violation";
import { Form } from "../../../src/ui/Form";
import { PeriodField, type Period } from "../../../src/ui/PeriodField";
import { DescribedText } from "../../support/described-text";

afterEach(cleanup);

const NAMES = { from: "since", to: "until" };
const NOTHING = vi.fn();
const INVERTED = "The start is after the end.";

function Fixture({ initial, min, max }: { initial: Period; min?: string; max?: string }) {
  const [value, setValue] = useState(initial);
  return <PeriodField label="Stay" names={NAMES} value={value} onChange={setValue} min={min} max={max} />;
}

/** The two ends, as a person finds them. */
class Ends {
  static get from(): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>("From");
  }

  static get to(): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>("To");
  }
}

describe("PeriodField", () => {
  it("is two native date inputs grouped under its label, each with its own name", () => {
    render(<Fixture initial={{ from: "2026-05-01", to: "" }} />);

    expect(screen.getByRole("group", { name: "Stay" })).toBeTruthy();
    expect([Ends.from.type, Ends.from.name, Ends.from.value]).toEqual(["date", "since", "2026-05-01"]);
    expect([Ends.to.type, Ends.to.name, Ends.to.value]).toEqual(["date", "until", ""]);
  });

  it("tells the host the whole period when one end changes, an empty end included", () => {
    const onChange = vi.fn();
    render(
      <PeriodField label="Stay" names={NAMES} value={{ from: "2026-05-01", to: "2026-05-04" }} onChange={onChange} />,
    );

    fireEvent.change(Ends.from, { target: { value: "2026-05-02" } });
    fireEvent.change(Ends.to, { target: { value: "" } });

    expect(onChange.mock.calls).toEqual([[{ from: "2026-05-02", to: "2026-05-04" }], [{ from: "2026-05-01", to: "" }]]);
  });

  it.each([
    [{ from: "", to: "" }, "2026-01-01", "2026-12-31", ["2026-01-01", "2026-12-31"], ["2026-01-01", "2026-12-31"]],
    [
      { from: "2026-03-01", to: "2026-04-01" },
      "2026-01-01",
      "2026-12-31",
      ["2026-01-01", "2026-04-01"],
      ["2026-03-01", "2026-12-31"],
    ],
    [{ from: "2026-03-01", to: "2026-04-01" }, undefined, undefined, ["", "2026-04-01"], ["2026-03-01", ""]],
    [
      { from: "2025-03-01", to: "2027-04-01" },
      "2026-01-01",
      "2026-12-31",
      ["2026-01-01", "2026-12-31"],
      ["2026-01-01", "2026-12-31"],
    ],
  ])("bounds each end by the other and by its own limits (%o, %s, %s)", (initial, min, max, fromBounds, toBounds) => {
    render(<Fixture initial={initial} min={min} max={max} />);

    expect([Ends.from.min, Ends.from.max]).toEqual(fromBounds);
    expect([Ends.to.min, Ends.to.max]).toEqual(toBounds);
  });

  it("warns of a start after the end without touching either", () => {
    render(<Fixture initial={{ from: "2026-05-01", to: "2026-05-04" }} />);
    expect(screen.getByRole("status").textContent).toBe("");

    fireEvent.change(Ends.from, { target: { value: "2026-05-09" } });

    expect(screen.getByRole("status").textContent).toBe(INVERTED);
    expect([Ends.from.value, Ends.to.value]).toEqual(["2026-05-09", "2026-05-04"]);
    for (const input of [Ends.from, Ends.to]) {
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(DescribedText.of(input)).toContain(INVERTED);
    }
  });

  it("does not warn of one single day nor of an open end", () => {
    render(<Fixture initial={{ from: "2026-05-04", to: "2026-05-04" }} />);
    fireEvent.change(Ends.to, { target: { value: "" } });

    expect(screen.getByRole("status").textContent).toBe("");
    expect(Ends.from.hasAttribute("aria-invalid")).toBe(false);
  });

  it("reads its hint and error with both ends and takes other words", () => {
    render(
      <PeriodField
        label="Estancia"
        hint="Both days count"
        error="Too long"
        labels={{ from: "Desde", to: "Hasta", inverted: "Del revés" }}
        names={NAMES}
        value={{ from: "2026-05-09", to: "2026-05-04" }}
        onChange={NOTHING}
      />,
    );

    for (const label of ["Desde", "Hasta"]) {
      const input = screen.getByLabelText(label);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(DescribedText.of(input)).toContain("Both days count Too long Del revés");
    }
  });

  it("puts each end's violations beside it and takes the focus to the wrong end", () => {
    const violations = [new Violation("until", "Closed that day")];
    render(
      <Form violations={violations} onSubmit={NOTHING}>
        <PeriodField label="Stay" names={NAMES} value={{ from: "", to: "" }} onChange={NOTHING} />
      </Form>,
    );

    expect(screen.queryByRole("alert")).toBeNull();
    expect(Ends.from.hasAttribute("aria-invalid")).toBe(false);
    expect(DescribedText.of(Ends.to)).toContain("Closed that day");
    expect(document.activeElement).toBe(Ends.to);
  });
});
