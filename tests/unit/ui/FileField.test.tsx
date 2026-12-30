// @vitest-environment jsdom
import { createRef, StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Violation } from "../../../src/core/violation";
import { FileField, type FileFieldProps } from "../../../src/ui/FileField";
import { Form } from "../../../src/ui/Form";
import { DescribedText } from "../../support/described-text";

afterEach(cleanup);

const CSV = new File(["name\n"], "list.csv", { type: "text/csv" });
const PHOTO = new File(["png"], "me.png", { type: "image/png" });

/** The field in a form of its own, and what a person does with it. */
class Field {
  static render(props: Partial<FileFieldProps> = {}) {
    return render(
      <StrictMode>
        <form aria-label="Upload">
          <FileField name="passengers" label="Passengers" {...props} />
        </form>
      </StrictMode>,
    );
  }

  static get input(): HTMLInputElement {
    return screen.getByLabelText("Passengers");
  }

  /**
   * What the browser does when files are chosen or dropped: the input holds them and fires `change`. jsdom lets no
   * test build a `FileList`, so the list and the emptying by `value = ""` are played here.
   */
  static choose(...files: File[]): void {
    const input = Field.input;
    let held = files;
    Object.defineProperty(input, "files", { configurable: true, get: () => held });
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => held[0]?.name ?? "",
      set: () => {
        held = [];
      },
    });
    fireEvent.change(input);
  }

  static reset(): void {
    act(() => screen.getByRole<HTMLFormElement>("form").reset());
  }
}

describe("FileField", () => {
  it("is a native file input named by its label, with what the host asks of it", () => {
    const ref = createRef<HTMLInputElement>();
    Field.render({ ref, accept: ".csv", multiple: true, required: true, disabled: true, hint: "One per flight" });

    expect(Field.input).toBe(ref.current);
    expect(Field.input.type).toBe("file");
    expect(Field.input.name).toBe("passengers");
    expect(Field.input.accept).toBe(".csv");
    expect([Field.input.multiple, Field.input.required, Field.input.disabled]).toEqual([true, true, true]);
    expect(DescribedText.of(Field.input)).toBe("One per flight");
  });

  it("hands the host the files that do", () => {
    const onChange = vi.fn();
    Field.render({ accept: ".csv", multiple: true, onChange });
    const other = new File(["b"], "more.csv");

    Field.choose(CSV, other);

    expect(onChange).toHaveBeenCalledExactlyOnceWith([CSV, other]);
    expect(Field.input.files).toHaveLength(2);
    expect(Field.input.getAttribute("aria-invalid")).toBeNull();
  });

  it.each([
    ["of another type", { accept: ".csv" }, PHOTO, "me.png is not an accepted type."],
    ["over the limit", { maxBytes: 4 }, CSV, "list.csv is over the limit of 4 bytes."],
  ])("empties itself for a file %s, and says which and why", (_case, rule, file, message) => {
    const onChange = vi.fn();
    Field.render({ ...rule, onChange });

    Field.choose(file);

    expect(onChange).toHaveBeenCalledExactlyOnceWith([]);
    expect(Field.input.files).toHaveLength(0);
    expect(Field.input.getAttribute("aria-invalid")).toBe("true");
    expect(DescribedText.of(Field.input)).toBe(message);
  });

  it("keeps none of several when one does not do", () => {
    const onChange = vi.fn();
    Field.render({ accept: ".csv", multiple: true, onChange });

    Field.choose(CSV, PHOTO);

    expect(onChange).toHaveBeenCalledExactlyOnceWith([]);
    expect(Field.input.files).toHaveLength(0);
  });

  it("takes other words for why", () => {
    Field.render({ accept: ".csv", labels: { wrongType: (name) => `${name}: solo CSV` } });

    Field.choose(PHOTO);

    expect(DescribedText.of(Field.input)).toBe("me.png: solo CSV");
  });

  it("drops its message with the next choice", () => {
    Field.render({ accept: ".csv" });
    Field.choose(PHOTO);

    Field.choose(CSV);

    expect(Field.input.getAttribute("aria-invalid")).toBeNull();
    expect(Field.input.hasAttribute("aria-describedby")).toBe(false);
  });

  it("drops its message when the form is reset, and not when the chooser is cancelled", () => {
    Field.render({ accept: ".csv" });
    Field.choose(PHOTO);

    fireEvent(Field.input, new Event("cancel", { bubbles: true }));
    expect(DescribedText.of(Field.input)).toContain("me.png");
    Field.reset();

    expect(Field.input.hasAttribute("aria-describedby")).toBe(false);
  });

  it("stops listening to the form once gone", () => {
    const stopped = vi.spyOn(HTMLFormElement.prototype, "removeEventListener");
    const { unmount } = Field.render();
    stopped.mockClear();

    unmount();

    expect(stopped).toHaveBeenCalledWith("reset", expect.any(Function));
    stopped.mockRestore();
  });

  it("works outside a form", () => {
    render(<FileField name="passengers" label="Passengers" accept=".csv" />);

    Field.choose(PHOTO);

    expect(DescribedText.of(Field.input)).toContain("me.png");
  });

  it("shows the host's error, its own and the server's together, and takes the focus for them", () => {
    render(
      <Form violations={[new Violation("passengers", "Ana is twice")]} onSubmit={() => undefined}>
        <FileField name="passengers" label="Passengers" accept=".csv" error="Send one list" />
      </Form>,
    );
    expect(document.activeElement).toBe(Field.input);

    Field.choose(PHOTO);

    expect(DescribedText.of(Field.input)).toBe("Send one listme.png is not an accepted type.Ana is twice");
  });

  it("tells a screen reader of a refusal, in a region that was there before it", () => {
    Field.render({ accept: ".csv" });
    const region = screen.getByRole("status");
    expect(region.textContent).toBe("");

    Field.choose(PHOTO);
    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toBe("me.png is not an accepted type.");

    Field.reset();
    expect(region.textContent).toBe("");
  });
});
