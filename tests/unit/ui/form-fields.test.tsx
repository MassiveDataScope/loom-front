// @vitest-environment jsdom
import { createRef, StrictMode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckboxField } from "../../../src/ui/CheckboxField";
import { DateField } from "../../../src/ui/DateField";
import { Form } from "../../../src/ui/Form";
import { NumberField } from "../../../src/ui/NumberField";
import { TextAreaField } from "../../../src/ui/TextAreaField";
import { Violation } from "../../../src/core/violation";
import { RadioField } from "../../../src/ui/RadioField";
import { SelectField } from "../../../src/ui/SelectField";
import { TextField } from "../../../src/ui/TextField";
import { DescribedText } from "../../support/described-text";

afterEach(cleanup);

const COLOURS = [
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
];

describe("TextField", () => {
  it("is named by its label and says its hint and error with the control", () => {
    render(<TextField name="title" label="Title" hint="As shown to readers" error="Too short" />);

    const input = screen.getByRole("textbox", { name: "Title" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(DescribedText.of(input)).toBe("As shown to readers Too short");
  });

  it("is not marked or described when there is nothing to say", () => {
    render(<TextField name="title" label="Title" error="" />);

    const input = screen.getByRole("textbox", { name: "Title" });
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
  });

  it("keeps the label as its name when it is hidden from view", () => {
    render(<TextField name="q" label="Search" isLabelHidden />);

    expect(screen.getByRole("textbox", { name: "Search" })).toBeTruthy();
    expect(screen.getByText("Search").className).toContain("nt-sr-only");
  });

  it("passes the native attributes, ref and events to the input, and keeps the host's description", () => {
    const ref = createRef<HTMLInputElement>();
    const onChange = vi.fn();
    render(
      <>
        <p id="outside">Outside help</p>
        <TextField
          ref={ref}
          id="own-id"
          name="title"
          label="Title"
          hint="Inside help"
          value="abc"
          maxLength={3}
          className="mine"
          aria-describedby="outside"
          onChange={onChange}
        />
      </>,
    );

    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    expect(ref.current).toBe(input);
    expect(input.id).toBe("own-id");
    expect(input.name).toBe("title");
    expect(input.value).toBe("abc");
    expect(input.maxLength).toBe(3);
    expect(input.className).toContain("mine");
    expect(DescribedText.of(input)).toBe("Outside help Inside help");
    fireEvent.change(input, { target: { value: "ab" } });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("keeps the host's own aria-invalid", () => {
    render(<TextField name="title" label="Title" aria-invalid />);

    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
  });

  it("gives two fields of the same name different ids", () => {
    render(
      <StrictMode>
        <TextField name="title" label="First" />
        <TextField name="title" label="Second" />
      </StrictMode>,
    );

    expect(screen.getByLabelText("First").id).not.toBe(screen.getByLabelText("Second").id);
  });
});

describe("SelectField", () => {
  it("offers its options on a native select named by its label", () => {
    render(<SelectField name="colour" label="Colour" options={COLOURS} defaultValue="blue" error="Pick another" />);

    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Colour" });
    expect([...select.options].map((option) => [option.value, option.text])).toEqual([
      ["red", "Red"],
      ["blue", "Blue"],
    ]);
    expect(select.value).toBe("blue");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(DescribedText.of(select)).toBe("Pick another");
  });
});

describe("CheckboxField", () => {
  it("is a native checkbox named by its label", () => {
    const onChange = vi.fn();
    render(<CheckboxField name="terms" label="I agree" hint="Required to go on" onChange={onChange} />);

    const checkbox = screen.getByRole<HTMLInputElement>("checkbox", { name: "I agree" });
    expect(DescribedText.of(checkbox)).toBe("Required to go on");
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe("RadioField", () => {
  it("groups native radios under its label and tells the host which was chosen", () => {
    const onChange = vi.fn();
    render(<RadioField name="colour" label="Colour" options={COLOURS} value="red" onChange={onChange} />);

    expect(screen.getByRole("radiogroup", { name: "Colour" })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Red" }).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Blue" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("blue");
  });

  it("marks the group invalid and reads hint and error with each option", () => {
    render(
      <RadioField
        name="colour"
        label="Colour"
        hint="For the cover"
        error="Choose one"
        options={COLOURS}
        value=""
        onChange={() => undefined}
      />,
    );

    expect(screen.getByRole("radiogroup").getAttribute("aria-invalid")).toBe("true");
    for (const radio of screen.getAllByRole("radio")) expect(DescribedText.of(radio)).toBe("For the cover Choose one");
  });

  it("sends the chosen option under its own name, as native radios do", () => {
    render(
      <form aria-label="Order">
        <RadioField name="colour" label="Colour" options={COLOURS} value="blue" onChange={() => undefined} />
      </form>,
    );

    const sent = new FormData(screen.getByRole<HTMLFormElement>("form", { name: "Order" }));

    expect([...sent]).toEqual([["colour", "blue"]]);
  });
});

describe("the native controls", () => {
  it("send their values under their names", () => {
    render(
      <form aria-label="Order">
        <TextField name="title" label="Title" defaultValue="Ms" />
        <SelectField name="colour" label="Colour" options={COLOURS} defaultValue="blue" />
        <CheckboxField name="terms" label="I agree" defaultChecked />
        <DateField name="day" label="Day" defaultValue="2026-03-29" />
      </form>,
    );

    const sent = new FormData(screen.getByRole<HTMLFormElement>("form", { name: "Order" }));

    expect([...sent]).toEqual([
      ["title", "Ms"],
      ["colour", "blue"],
      ["terms", "on"],
      ["day", "2026-03-29"],
    ]);
  });
});

describe("DateField", () => {
  it("is a native date input whose value is the text of the day", () => {
    const onChange = vi.fn<(value: string) => void>();
    render(
      <DateField name="day" label="Day" defaultValue="2026-03-29" onChange={(event) => onChange(event.target.value)} />,
    );

    const input = screen.getByLabelText<HTMLInputElement>("Day");
    expect(input.type).toBe("date");
    expect(input.value).toBe("2026-03-29");
    fireEvent.change(input, { target: { value: "2026-10-25" } });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-10-25");
  });
});

describe("TextAreaField", () => {
  it("is a native textarea named by its label, with its hint and error, ref and attributes", () => {
    const ref = createRef<HTMLTextAreaElement>();
    render(<TextAreaField ref={ref} name="notes" label="Notes" hint="Anything else" error="Too long" rows={4} />);

    const area = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Notes" });
    expect(area).toBe(ref.current);
    expect(area.tagName).toBe("TEXTAREA");
    expect(area.rows).toBe(4);
    expect(area.getAttribute("aria-invalid")).toBe("true");
    expect(DescribedText.of(area)).toBe("Anything else Too long");
  });

  it("shows the violations of its name, takes the focus for them and sends its text", () => {
    const violations = [new Violation("notes", "No links")];
    render(
      <Form aria-label="Order" violations={violations} onSubmit={() => undefined}>
        <TextAreaField name="notes" label="Notes" defaultValue={"one\ntwo"} />
      </Form>,
    );

    const area = screen.getByRole("textbox", { name: "Notes" });
    expect(DescribedText.of(area)).toBe("No links");
    expect(document.activeElement).toBe(area);
    expect(new FormData(screen.getByRole<HTMLFormElement>("form")).get("notes")).toBe("one\ntwo");
  });
});

describe("NumberField", () => {
  it("is a text input that asks for the decimal keyboard and hands over the text as typed", () => {
    const onChange = vi.fn<(value: string) => void>();
    render(<NumberField name="weight" label="Weight" onChange={(event) => onChange(event.target.value)} />);

    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Weight" });
    fireEvent.change(input, { target: { value: "1,5" } });

    expect(input.type).toBe("text");
    expect(input.inputMode).toBe("decimal");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("1,5");
  });

  it("takes another keyboard from the host, for a number with a sign", () => {
    render(<NumberField name="offset" label="Offset" inputMode="text" />);

    expect(screen.getByRole<HTMLInputElement>("textbox").inputMode).toBe("text");
  });

  it("reads its unit with the control, before its hint, errors and the host's own description", () => {
    render(
      <>
        <p id="outside">Outside help</p>
        <NumberField
          name="weight"
          label="Weight"
          unit="kg"
          hint="Without the bag"
          error="Too heavy"
          aria-describedby="outside"
        />
      </>,
    );

    const input = screen.getByRole("textbox", { name: "Weight" });
    expect(DescribedText.of(input)).toBe("kg Outside help Without the bag Too heavy");
    expect(screen.getByText("kg")).toBeTruthy();
  });

  it("is described by nothing when it has no unit, hint or error", () => {
    render(<NumberField name="weight" label="Weight" />);

    expect(screen.getByRole("textbox").hasAttribute("aria-describedby")).toBe(false);
  });

  it("shows the violations of its name and takes the focus for them", () => {
    render(
      <Form violations={[new Violation("weight", "Over the limit")]} onSubmit={() => undefined}>
        <NumberField name="weight" label="Weight" unit="kg" />
      </Form>,
    );

    const input = screen.getByRole("textbox", { name: "Weight" });
    expect(DescribedText.of(input)).toBe("kg Over the limit");
    expect(document.activeElement).toBe(input);
  });
});
