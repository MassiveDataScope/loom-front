import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DataTable,
  type DataTableColumn,
  type DataTableHandle,
  type DataTableProps,
  type TableChecks,
} from "../../../src/ui";

interface Part {
  readonly id: string;
  readonly name: string;
}

const PARTS: readonly Part[] = [
  { id: "a", name: "Axle" },
  { id: "b", name: "Bolt" },
  { id: "c", name: "Cam" },
];

const drawn = vi.fn<(id: string) => void>();
const COLUMNS: readonly DataTableColumn<Part>[] = [
  {
    key: "name",
    header: "Name",
    cell: (part) => {
      drawn(part.id);
      return part.name;
    },
    isRowHeader: true,
  },
];

afterEach(() => {
  cleanup();
  drawn.mockReset();
});

type CheckedPartsProps = Pick<DataTableProps<Part>, "selection" | "empty" | "ref"> & {
  readonly initial?: readonly string[];
  readonly rows?: readonly Part[];
  readonly disabled?: readonly string[];
  readonly labels?: TableChecks<Part>["labels"];
  readonly onChange?: (keys: ReadonlySet<string>) => void;
};

function CheckedParts({ initial = [], rows = PARTS, disabled = [], labels, onChange, ...props }: CheckedPartsProps) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set(initial));
  return (
    <DataTable
      label="Parts"
      columns={COLUMNS}
      rows={rows}
      rowKey={(part) => part.id}
      checks={{
        keys,
        onChange: (next) => {
          setKeys(next);
          onChange?.(next);
        },
        rowLabel: (part) => `Select ${part.name}`,
        isDisabled: (part) => disabled.includes(part.id),
        labels,
      }}
      {...props}
    />
  );
}

/** What a test reads of the table on screen. */
class Checks {
  static of(name: string): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>("checkbox", { name: `Select ${name}` });
  }

  static get all(): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>("checkbox", { name: "Select all rows on this page" });
  }

  static get header() {
    return { checked: Checks.all.checked, mixed: Checks.all.indeterminate };
  }

  static rowOf(name: string): HTMLTableRowElement {
    return Checks.of(name).closest("tr")!;
  }

  static lastKeys(onChange: ReturnType<typeof vi.fn>): string[] {
    return [...(onChange.mock.lastCall?.[0] as ReadonlySet<string>)];
  }

  static selecting(onSelect = vi.fn(), onOpen = vi.fn()) {
    return { selectedKey: null, onSelect, onOpen };
  }
}

describe("a table with checkboxes only", () => {
  it("stays a plain table whose checkboxes are tab stops", () => {
    render(<CheckedParts />);
    expect(screen.getByRole("table", { name: "Parts" })).toBeTruthy();
    expect(Checks.of("Axle").hasAttribute("tabindex")).toBe(false);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("checks and unchecks a row, handing over a new set each time", () => {
    const onChange = vi.fn();
    render(<CheckedParts onChange={onChange} />);

    fireEvent.click(Checks.of("Bolt"));
    const first = onChange.mock.lastCall?.[0];
    fireEvent.click(Checks.of("Bolt"));

    expect([...first]).toEqual(["b"]);
    expect(Checks.lastKeys(onChange)).toEqual([]);
    expect(onChange.mock.lastCall?.[0]).not.toBe(first);
  });

  it("redraws only the row that was checked", () => {
    render(<CheckedParts />);
    drawn.mockReset();

    fireEvent.click(Checks.of("Bolt"));

    expect(drawn.mock.calls).toEqual([["b"]]);
    expect(Checks.rowOf("Bolt").hasAttribute("data-checked")).toBe(true);
  });

  it("spans group headings and the empty message over the checkbox column too", () => {
    render(<CheckedParts rows={[]} empty="No parts" />);
    expect(screen.getByRole("cell", { name: "No parts" }).getAttribute("colspan")).toBe("2");
    cleanup();
    render(
      <DataTable
        label="Parts"
        columns={COLUMNS}
        groups={[{ key: "one", heading: "Shelf one", rows: PARTS }]}
        rowKey={(part) => part.id}
        checks={{ keys: new Set(), onChange: () => undefined, rowLabel: (part) => part.name }}
      />,
    );
    expect(screen.getByRole("rowheader", { name: "Shelf one" }).getAttribute("colspan")).toBe("2");
  });
});

describe("the header checkbox", () => {
  it.each([
    ["none", [], { checked: false, mixed: false }],
    ["some", ["a"], { checked: false, mixed: true }],
    ["all", ["a", "b", "c"], { checked: true, mixed: false }],
  ])("shows %s of the page's rows checked", (_how, initial, state) => {
    render(<CheckedParts initial={initial} />);
    expect(Checks.header).toEqual(state);
  });

  it("checks all of them, then none, keeping the keys of other pages", () => {
    const onChange = vi.fn();
    render(<CheckedParts initial={["elsewhere", "a"]} onChange={onChange} />);

    fireEvent.click(Checks.all);
    expect(Checks.lastKeys(onChange)).toEqual(["elsewhere", "a", "b", "c"]);
    expect(Checks.header).toEqual({ checked: true, mixed: false });

    fireEvent.click(Checks.all);
    expect(Checks.lastKeys(onChange)).toEqual(["elsewhere"]);
    expect(Checks.header).toEqual({ checked: false, mixed: false });
  });

  it("leaves a disabled row as it is, checked or not", () => {
    const onChange = vi.fn();
    render(<CheckedParts initial={["c"]} disabled={["b", "c"]} onChange={onChange} />);
    expect(Checks.of("Bolt").disabled).toBe(true);
    expect(Checks.header).toEqual({ checked: false, mixed: false });

    fireEvent.click(Checks.all);
    expect(Checks.lastKeys(onChange)).toEqual(["c", "a"]);
    fireEvent.click(Checks.all);
    expect(Checks.lastKeys(onChange)).toEqual(["c"]);
  });

  it.each([
    ["no row", [], []],
    ["no row that can be checked", PARTS, ["a", "b", "c"]],
  ])("is disabled with %s, and the frame takes the focus", (_what, rows, disabled) => {
    render(<CheckedParts rows={rows} disabled={disabled} />);
    expect(Checks.all.disabled).toBe(true);
    expect(Checks.header).toEqual({ checked: false, mixed: false });
    expect(screen.getByRole("region", { name: "Parts" }).tabIndex).toBe(0);
  });

  it("takes the host's words", () => {
    render(<CheckedParts labels={{ all: "Todas" }} />);
    expect(screen.getByRole("checkbox", { name: "Todas" })).toBeTruthy();
  });
});

describe("checkboxes in a grid", () => {
  const press = (name: string, key: string, more: object = {}) =>
    fireEvent.keyDown(Checks.rowOf(name), { key, ...more });

  it("leaves the row as the tab stop and the header checkbox as one of its own", () => {
    render(<CheckedParts selection={Checks.selecting()} />);
    expect(screen.getByRole("grid", { name: "Parts" })).toBeTruthy();
    expect(Checks.of("Axle").tabIndex).toBe(-1);
    expect(Checks.all.hasAttribute("tabindex")).toBe(false);
  });

  it("checks with Space and selects or opens with Enter", () => {
    const [onSelect, onOpen] = [vi.fn(), vi.fn()];
    render(<CheckedParts selection={Checks.selecting(onSelect, onOpen)} />);

    press("Bolt", " ");
    expect(Checks.of("Bolt").checked).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();

    press("Bolt", "Enter");
    expect(onOpen).toHaveBeenCalledWith(PARTS[1]);
    press("Bolt", " ");
    expect(Checks.of("Bolt").checked).toBe(false);
  });

  it("does not toggle while Space is held, and still keeps the page from scrolling", () => {
    render(<CheckedParts selection={Checks.selecting()} />);
    press("Bolt", " ");

    const isLeftToTheBrowser = press("Bolt", " ", { repeat: true });

    expect(isLeftToTheBrowser).toBe(false);
    expect(Checks.of("Bolt").checked).toBe(true);
  });

  it("does nothing with Space on a disabled row, scrolling included", () => {
    const onChange = vi.fn();
    const onSelect = vi.fn();
    render(<CheckedParts disabled={["b"]} selection={Checks.selecting(onSelect)} onChange={onChange} />);

    const isLeftToTheBrowser = press("Bolt", " ");

    expect(isLeftToTheBrowser).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does not select the row from its checkbox or the label around it", () => {
    const onSelect = vi.fn();
    render(<CheckedParts selection={Checks.selecting(onSelect)} />);

    fireEvent.click(Checks.of("Bolt").closest("label")!);

    expect(Checks.of("Bolt").checked).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("selects with Space as before when nothing is checked", () => {
    const onSelect = vi.fn();
    render(
      <DataTable
        label="Parts"
        columns={COLUMNS}
        rows={PARTS}
        rowKey={(part) => part.id}
        selection={Checks.selecting(onSelect)}
      />,
    );

    fireEvent.keyDown(screen.getByRole("row", { name: "Bolt" }), { key: " " });

    expect(onSelect).toHaveBeenCalledWith(PARTS[1], "keyboard");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("focusRow on a table with checkboxes only", () => {
  const reveal = vi.fn();
  beforeEach(() => (Element.prototype.scrollIntoView = reveal));
  afterEach(() => reveal.mockReset());

  it("focuses the checkbox of the row and brings its cell into view", () => {
    const handle = createRef<DataTableHandle>();
    render(<CheckedParts ref={handle} />);

    expect(handle.current?.focusRow("b")).toBe(true);

    expect(document.activeElement).toBe(Checks.of("Bolt"));
    expect(reveal.mock.contexts).toEqual([Checks.of("Bolt").closest("td")]);
  });

  it.each([
    ["a disabled row", "b"],
    ["a row that is not there", "z"],
  ])("says no for %s and leaves the focus where it was", (_what, key) => {
    const handle = createRef<DataTableHandle>();
    render(<CheckedParts ref={handle} disabled={["b"]} />);

    expect(handle.current?.focusRow(key)).toBe(false);

    expect(document.activeElement).toBe(document.body);
  });

  it("still focuses the row itself in a table that selects, disabled or not", () => {
    const handle = createRef<DataTableHandle>();
    render(<CheckedParts ref={handle} disabled={["b"]} selection={Checks.selecting()} />);

    expect(handle.current?.focusRow("b")).toBe(true);

    expect(document.activeElement).toBe(Checks.rowOf("Bolt"));
  });
});

it("keeps the header mixed while the host has not taken the change", () => {
  render(
    <DataTable
      label="Parts"
      columns={COLUMNS}
      rows={PARTS}
      rowKey={(part) => part.id}
      checks={{ keys: new Set(["a"]), onChange: vi.fn(), rowLabel: (part) => `Select ${part.name}` }}
    />,
  );

  fireEvent.click(Checks.all);

  expect(Checks.all.indeterminate).toBe(true);
  expect(Checks.all.checked).toBe(false);
});
