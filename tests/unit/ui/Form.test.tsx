// @vitest-environment jsdom
import { StrictMode, useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Violation } from "../../../src/core/violation";
import { Form } from "../../../src/ui/Form";
import { RadioField } from "../../../src/ui/RadioField";
import { TextField } from "../../../src/ui/TextField";
import { DescribedText } from "../../support/described-text";

afterEach(cleanup);

const NO_SUBMIT = vi.fn();
const SIZES = [
  { value: "s", label: "Small" },
  { value: "l", label: "Large" },
];
const TITLE_TAKEN = new Violation("title", "Already taken");
const TITLE_SHORT = new Violation("title", "Too short");
const COUPON_EXPIRED = new Violation("coupon", "Expired");

interface FixtureProps {
  readonly violations?: readonly Violation[];
  readonly hasCoupon?: boolean;
  readonly titleError?: string;
}

function Fixture({ violations, hasCoupon = false, titleError }: FixtureProps) {
  return (
    <StrictMode>
      <Form violations={violations} onSubmit={NO_SUBMIT}>
        <TextField name="author" label="Author" />
        <TextField name="title" label="Title" error={titleError} />
        {hasCoupon ? <TextField name="coupon" label="Coupon" /> : null}
        <button type="submit">Save</button>
      </Form>
    </StrictMode>
  );
}

describe("Form", () => {
  it("is not submitted natively nor validated by the browser", () => {
    const onSubmit = vi.fn();
    render(
      <Form aria-label="Post" className="mine" onSubmit={onSubmit}>
        <TextField name="title" label="Title" required />
        <button type="submit">Save</button>
      </Form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form", { name: "Post" });

    const isNotPrevented = fireEvent.submit(form);

    expect(form.noValidate).toBe(true);
    expect(form.className).toContain("mine");
    expect(isNotPrevented).toBe(false);
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("shows every violation of a field beside it, with the host's own error", () => {
    render(<Fixture violations={[TITLE_TAKEN, TITLE_SHORT]} titleError="Required here" />);

    const title = screen.getByRole("textbox", { name: "Title" });
    expect(title.getAttribute("aria-invalid")).toBe("true");
    expect(DescribedText.of(title)).toBe("Required hereAlready takenToo short");
    expect(screen.getByRole("textbox", { name: "Author" }).hasAttribute("aria-invalid")).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says at the top, with their field, the violations no field on screen takes", () => {
    render(<Fixture violations={[COUPON_EXPIRED, TITLE_TAKEN, new Violation("total", "Too high")]} />);

    const notice = screen.getByRole("alert");
    expect(
      within(notice)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["coupon Expired", "total Too high"]);
    expect(notice.parentElement?.firstElementChild).toBe(notice);
  });

  it("words the notice with the labels given", () => {
    render(
      <Form violations={[COUPON_EXPIRED]} labels={{ unplaced: "Revisa también" }} onSubmit={NO_SUBMIT}>
        x
      </Form>,
    );

    expect(screen.getByRole("alert").textContent).toContain("Revisa también");
  });

  it("moves a message between the notice and its field as the field comes and goes", () => {
    const violations = [COUPON_EXPIRED];
    const { rerender } = render(<Fixture violations={violations} />);
    expect(screen.getByRole("alert").textContent).toContain("Expired");

    rerender(<Fixture violations={violations} hasCoupon />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(DescribedText.of(screen.getByRole("textbox", { name: "Coupon" }))).toBe("Expired");

    rerender(<Fixture violations={violations} />);
    expect(screen.getByRole("alert").textContent).toContain("Expired");
    expect(screen.getAllByText("Expired")).toHaveLength(1);
  });

  it("says a violation beside every field of a repeated name, and keeps it while one of them stays", () => {
    function Twins() {
      const [hasSecond, setHasSecond] = useState(true);
      return (
        <Form violations={[TITLE_TAKEN]} onSubmit={NO_SUBMIT}>
          <TextField name="title" label="First" />
          {hasSecond ? <TextField name="title" label="Second" /> : null}
          <button type="button" onClick={() => setHasSecond(false)}>
            Drop
          </button>
        </Form>
      );
    }
    render(<Twins />);
    for (const label of ["First", "Second"]) {
      expect(DescribedText.of(screen.getByRole("textbox", { name: label }))).toBe("Already taken");
    }
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Drop" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(DescribedText.of(screen.getByRole("textbox", { name: "First" }))).toBe("Already taken");
  });

  it("follows a field that changes its name", () => {
    function Renamed({ name }: { readonly name: string }) {
      return (
        <Form violations={[COUPON_EXPIRED]} onSubmit={NO_SUBMIT}>
          <TextField name={name} label="Code" />
        </Form>
      );
    }
    const { rerender } = render(<Renamed name="coupon" />);
    expect(screen.queryByRole("alert")).toBeNull();

    rerender(<Renamed name="voucher" />);
    expect(screen.getByRole("alert").textContent).toContain("Expired");
  });
});

describe("the focus of a Form", () => {
  it("goes to the first field with a violation in the order of the page, not of the list", () => {
    const violations = [TITLE_TAKEN, new Violation("author", "Unknown")];
    const { rerender } = render(<Fixture />);

    rerender(<Fixture violations={violations} />);

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Author" }));
  });

  it("goes there for violations the form is mounted with", () => {
    render(<Fixture violations={[TITLE_TAKEN]} />);

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Title" }));
  });

  it("stays put while the same list is painted again, and moves for a new one", () => {
    const violations = [TITLE_TAKEN];
    const { rerender } = render(<Fixture violations={violations} />);
    const author = screen.getByRole("textbox", { name: "Author" });
    author.focus();

    rerender(<Fixture violations={violations} hasCoupon />);
    expect(document.activeElement).toBe(author);

    rerender(<Fixture violations={[...violations]} hasCoupon />);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Title" }));
  });

  it("does not move for an empty list nor for the host's own error", () => {
    const { rerender } = render(<Fixture />);

    rerender(<Fixture violations={[]} titleError="Required here" />);

    expect(document.activeElement).toBe(document.body);
  });

  it("goes to the notice when no field takes any of them", () => {
    render(<Fixture violations={[COUPON_EXPIRED]} />);

    expect(document.activeElement).toBe(screen.getByRole("alert"));
  });

  it("goes to the notice when the only field with one cannot take it", () => {
    render(
      <Form violations={[TITLE_TAKEN, COUPON_EXPIRED]} onSubmit={NO_SUBMIT}>
        <TextField name="title" label="Title" disabled />
      </Form>,
    );

    expect(document.activeElement).toBe(screen.getByRole("alert"));
  });

  it.each([
    ["l", "Large"],
    ["", "Small"],
  ])("goes in a group of options to the chosen one or the first (%s)", (value, expected) => {
    render(
      <Form violations={[new Violation("size", "Sold out")]} onSubmit={NO_SUBMIT}>
        <RadioField name="size" label="Size" options={SIZES} value={value} onChange={NO_SUBMIT} />
      </Form>,
    );

    expect(document.activeElement).toBe(screen.getByRole("radio", { name: expected }));
  });
});

describe("the violations no field takes", () => {
  it("lead with the error icon, which assistive technology does not read", () => {
    render(<Form violations={[COUPON_EXPIRED]} onSubmit={NO_SUBMIT} />);

    expect(screen.getByRole("alert").firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
