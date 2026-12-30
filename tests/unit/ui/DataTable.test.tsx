import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef, StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DataTable,
  type DataTableColumn,
  type DataTableGroup,
  type DataTableHandle,
  type DataTableProps,
  type TableSort,
} from "../../../src/ui";

interface Part {
  readonly id: string;
  readonly name: string;
  readonly stock: number;
}

const PARTS: readonly Part[] = [
  { id: "a", name: "Axle", stock: 4 },
  { id: "b", name: "Bolt", stock: 90 },
  { id: "c", name: "Cam", stock: 0 },
];

const COLUMNS: readonly DataTableColumn<Part>[] = [
  { key: "name", header: "Name", cell: (part) => part.name, isRowHeader: true, isSortable: true },
  {
    key: "stock",
    header: "Stock",
    cell: (part) => part.stock,
    alignment: "end",
    className: "narrow",
    isSortable: true,
  },
];

const GROUPS: readonly DataTableGroup<Part>[] = [
  { key: "one", heading: "Shelf one", rows: PARTS.slice(0, 2) },
  { key: "none", heading: "Empty shelf", rows: [] },
  { key: "two", heading: "Shelf two", rows: PARTS.slice(2) },
];

const keyOf = (part: Part) => part.id;
const scrolled = vi.fn<(row: string, options: unknown) => void>();

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, options?: unknown) {
    scrolled(this.textContent ?? "", options);
  };
});

afterEach(() => {
  cleanup();
  scrolled.mockReset();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

const rowOf = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}`) });
const tabStops = () => screen.getAllByRole("row").filter((row) => row.getAttribute("tabindex") === "0");
const focusOn = (name: string) => act(() => rowOf(name).focus());
const press = (name: string, key: string, modifiers: object = {}) =>
  fireEvent.keyDown(rowOf(name), { key, ...modifiers });

type PartsTableProps = Pick<DataTableProps<Part>, "selection" | "sorting" | "ref"> & {
  readonly rows?: readonly Part[];
};

/** The table most tests draw: every part, unless they say otherwise. */
function PartsTable({ rows = PARTS, ...props }: PartsTableProps) {
  return <DataTable label="Parts" columns={COLUMNS} rows={rows} rowKey={keyOf} {...props} />;
}

describe("a table without selection", () => {
  it("is a plain table with a name, column headers and row headers", () => {
    render(<PartsTable />);
    const table = screen.getByRole("table", { name: "Parts" });
    const textsOf = (role: string) =>
      within(table)
        .getAllByRole(role)
        .map((cell) => cell.textContent);
    expect(textsOf("columnheader")).toEqual(["Name", "Stock"]);
    expect(textsOf("rowheader")).toEqual(["Axle", "Bolt", "Cam"]);
    expect(screen.queryByRole("grid")).toBeNull();
    expect(rowOf("Axle").hasAttribute("tabindex")).toBe(false);
    expect(rowOf("Axle").hasAttribute("aria-selected")).toBe(false);
  });

  it("takes its name from another element", () => {
    render(
      <>
        <h2 id="title">Spare parts</h2>
        <DataTable labelledBy="title" columns={COLUMNS} rows={PARTS} rowKey={keyOf} />
      </>,
    );
    expect(screen.getByRole("table", { name: "Spare parts" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Spare parts" })).toBeTruthy();
  });

  it("puts a column's class and alignment on its header and cells", () => {
    render(<PartsTable />);
    for (const cell of [
      screen.getByRole("columnheader", { name: "Stock" }),
      screen.getByRole("cell", { name: "90" }),
    ]) {
      expect(cell.classList.contains("narrow")).toBe(true);
      expect(cell.getAttribute("data-align")).toBe("end");
    }
  });

  it("has a frame the keyboard reaches, with the table's name, when nothing inside takes the focus", () => {
    render(<PartsTable />);
    expect(screen.getByRole("region", { name: "Parts" }).tabIndex).toBe(0);
  });

  it.each([
    ["rows", { selection: { selectedKey: null, onSelect: () => undefined } }],
    ["sort buttons", { sorting: { current: null, onSort: () => undefined } }],
  ])("leaves the frame out of the tab order when its %s take the focus", (_what, props) => {
    render(<PartsTable {...props} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("groups", () => {
  it("draws each as a row group under its heading, an empty one included", () => {
    render(<DataTable label="Parts" columns={COLUMNS} groups={GROUPS} rowKey={keyOf} />);
    const headings = ["Shelf one", "Empty shelf", "Shelf two"].map((name) => screen.getByRole("rowheader", { name }));
    expect(headings.map((heading) => heading.getAttribute("scope"))).toEqual(["rowgroup", "rowgroup", "rowgroup"]);
    expect(headings.map((heading) => heading.getAttribute("colspan"))).toEqual(["2", "2", "2"]);
    expect(headings.map((heading) => heading.closest("tbody")?.rows.length)).toEqual([3, 1, 2]);
  });
});

describe("sorting", () => {
  const sorted = (onSort: (sort: TableSort) => void, sort: TableSort | null) => (
    <PartsTable sorting={{ current: sort, onSort }} />
  );
  const clickSort = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("asks for ascending on another column and for the opposite on the sorted one, without moving rows", () => {
    const onSort = vi.fn();
    const view = render(sorted(onSort, null));
    clickSort("Stock");
    expect(onSort).toHaveBeenLastCalledWith({ column: "stock", direction: "ascending" });

    view.rerender(sorted(onSort, { column: "stock", direction: "ascending" }));
    clickSort("Stock");
    expect(onSort).toHaveBeenLastCalledWith({ column: "stock", direction: "descending" });
    clickSort("Name");
    expect(onSort).toHaveBeenLastCalledWith({ column: "name", direction: "ascending" });

    view.rerender(sorted(onSort, { column: "stock", direction: "descending" }));
    clickSort("Stock");
    expect(onSort).toHaveBeenLastCalledWith({ column: "stock", direction: "ascending" });
    expect(screen.getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["Axle", "Bolt", "Cam"]);
  });

  it("marks only the sorted column", () => {
    render(sorted(() => undefined, { column: "stock", direction: "descending" }));
    expect(screen.getByRole("columnheader", { name: "Stock" }).getAttribute("aria-sort")).toBe("descending");
    expect(screen.getByRole("columnheader", { name: "Name" }).hasAttribute("aria-sort")).toBe(false);
  });

  it("has no sort button without a way to sort", () => {
    render(<PartsTable />);
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

function Pickable({
  initial = null,
  rows = PARTS,
  onSelect,
  onOpen,
}: {
  readonly initial?: string | null;
  readonly rows?: readonly Part[];
  readonly onSelect?: (key: string, by: string) => void;
  readonly onOpen?: (part: Part) => void;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <PartsTable
      rows={rows}
      selection={{
        selectedKey: selected,
        onSelect: (part, by) => {
          onSelect?.(part.id, by);
          setSelected(part.id);
        },
        onOpen,
      }}
    />
  );
}

describe("a table with no rows", () => {
  const NOTHING = <button type="button">Clear filters</button>;
  const emptyGroups: readonly DataTableGroup<Part>[] = [{ key: "none", heading: "Empty shelf", rows: [] }];

  it.each([
    ["rows", { rows: [] }],
    ["groups without rows", { groups: emptyGroups }],
    ["no group", { groups: [] }],
  ])("shows what it was given in one cell over all the columns: %s", (_what, content) => {
    render(<DataTable label="Parts" columns={COLUMNS} rowKey={keyOf} empty="No parts" {...content} />);
    const cell = screen.getByRole("cell", { name: "No parts" });
    expect(cell.getAttribute("colspan")).toBe("2");
    expect(cell.closest("table")).toBe(screen.getByRole("table", { name: "Parts" }));
  });

  it("keeps the headings of its empty groups above it", () => {
    render(<DataTable label="Parts" columns={COLUMNS} rowKey={keyOf} groups={emptyGroups} empty="No parts" />);
    const lastRow = screen.getAllByRole("row").at(-1);
    expect(screen.getByRole("rowheader", { name: "Empty shelf" })).toBeTruthy();
    expect(lastRow?.textContent).toBe("No parts");
  });

  it("shows nothing of it when there are rows", () => {
    render(<DataTable label="Parts" columns={COLUMNS} rows={PARTS} rowKey={keyOf} empty="No parts" />);
    expect(screen.queryByText("No parts")).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(PARTS.length + 1);
  });

  it.each([
    ["without it", undefined],
    ["given null", null],
    ["given false", false],
    ["given true", true],
  ])("has only its header %s", (_how, empty) => {
    render(<DataTable label="Parts" columns={COLUMNS} rows={[]} rowKey={keyOf} empty={empty} />);
    expect(screen.getAllByRole("row")).toHaveLength(1);
  });

  it("is, as a grid, a cell that is no row to walk, choose or open", () => {
    const onSelect = vi.fn();
    const onOpen = vi.fn();
    render(
      <DataTable
        label="Parts"
        columns={COLUMNS}
        rows={[]}
        rowKey={keyOf}
        selection={{ selectedKey: null, onSelect, onOpen }}
        empty={NOTHING}
      />,
    );
    const cell = screen.getByRole("cell");
    const button = within(cell).getByRole("button", { name: "Clear filters" });
    expect(tabStops()).toEqual([]);
    expect(screen.getByRole("region", { name: "Parts" }).tabIndex).toBe(0);
    for (const target of [cell, button]) {
      fireEvent.click(target);
      fireEvent.doubleClick(target);
      expect(fireEvent.keyDown(target, { key: "ArrowDown" })).toBe(true);
    }
    expect(onSelect).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe("a table with selection", () => {
  it("is a grid that says which row is selected", () => {
    render(<Pickable initial="b" />);
    expect(screen.getByRole("grid", { name: "Parts" })).toBeTruthy();
    expect(["Axle", "Bolt", "Cam"].map((name) => rowOf(name).getAttribute("aria-selected"))).toEqual([
      "false",
      "true",
      "false",
    ]);
  });

  it.each([
    ["the selected row", "b", "Bolt"],
    ["the first row without a selection", null, "Axle"],
    ["the first row when the selected one is not here", "z", "Axle"],
  ])("has one tab stop: %s", (_case, initial, name) => {
    render(<Pickable initial={initial} />);
    expect(tabStops()).toEqual([rowOf(name)]);
  });

  it("keeps one tab stop when the rows are replaced, without choosing or taking the focus", () => {
    const onSelect = vi.fn();
    const view = render(<Pickable initial="b" onSelect={onSelect} />);
    view.rerender(<Pickable initial="b" onSelect={onSelect} rows={[{ id: "d", name: "Dowel", stock: 1 }]} />);
    expect(tabStops()).toEqual([rowOf("Dowel")]);
    expect(rowOf("Dowel").getAttribute("aria-selected")).toBe("false");
    expect(document.activeElement).toBe(document.body);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("chooses nothing when a row receives the focus", () => {
    const onSelect = vi.fn();
    render(<Pickable onSelect={onSelect} />);
    focusOn("Bolt");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([
    ["ArrowDown", "Bolt", "Cam", "c"],
    ["ArrowUp", "Bolt", "Axle", "a"],
    ["Home", "Cam", "Axle", "a"],
    ["End", "Axle", "Cam", "c"],
  ])("moves and chooses with %s", (key, from, to, chosen) => {
    const onSelect = vi.fn();
    render(<Pickable onSelect={onSelect} />);
    focusOn(from);
    expect(press(from, key)).toBe(false);
    expect(document.activeElement).toBe(rowOf(to));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(chosen, "keyboard");
    expect(tabStops()).toEqual([rowOf(to)]);
  });

  it.each([
    ["ArrowUp", "Axle"],
    ["Home", "Axle"],
    ["ArrowDown", "Cam"],
    ["End", "Cam"],
  ])("does nothing with %s at that end", (key, from) => {
    const onSelect = vi.fn();
    render(<Pickable onSelect={onSelect} />);
    focusOn(from);
    press(from, key);
    expect(document.activeElement).toBe(rowOf(from));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("walks over group headings", () => {
    const onSelect = vi.fn();
    render(
      <DataTable
        label="Parts"
        columns={COLUMNS}
        groups={GROUPS}
        rowKey={keyOf}
        selection={{ selectedKey: null, onSelect }}
      />,
    );
    press("Bolt", "ArrowDown");
    expect(document.activeElement).toBe(rowOf("Cam"));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(PARTS[2], "keyboard");
  });

  it.each(["ctrlKey", "altKey", "metaKey", "shiftKey"])("leaves a key pressed with %s alone", (modifier) => {
    const onSelect = vi.fn();
    render(<Pickable onSelect={onSelect} />);
    focusOn("Bolt");
    for (const key of ["ArrowDown", "Home", "Enter", " "]) {
      expect(press("Bolt", key, { [modifier]: true })).toBe(true);
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("chooses with Space and opens with Enter or a double click", () => {
    const onSelect = vi.fn();
    const onOpen = vi.fn();
    render(<Pickable onSelect={onSelect} onOpen={onOpen} />);
    expect(press("Bolt", " ")).toBe(false);
    expect(onSelect).toHaveBeenLastCalledWith("b", "keyboard");
    expect(onOpen).not.toHaveBeenCalled();
    press("Cam", "Enter");
    expect(onOpen).toHaveBeenLastCalledWith(PARTS[2]);
    fireEvent.doubleClick(screen.getByText("Axle"));
    expect(onOpen).toHaveBeenLastCalledWith(PARTS[0]);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("chooses with Enter when nothing opens", () => {
    const onSelect = vi.fn();
    render(<Pickable onSelect={onSelect} />);
    press("Cam", "Enter");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("c", "keyboard");
  });

  it("chooses a clicked row as a pointer choice", () => {
    const onSelect = vi.fn();
    render(<Pickable onSelect={onSelect} />);
    fireEvent.click(screen.getByText("Bolt"));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("b", "pointer");
    expect(rowOf("Bolt").getAttribute("aria-selected")).toBe("true");
  });

  it.each([
    ["a link", <a href="#x">control</a>],
    ["a button", <button type="button">control</button>],
    ["a field", <input aria-label="control" />],
    [
      "a label",
      <label>
        control
        <input />
      </label>,
    ],
    [
      "a summary",
      <details>
        <summary>control</summary>
      </details>,
    ],
  ])("leaves a click and a key born in %s to it", (_what, control) => {
    const onSelect = vi.fn();
    const onOpen = vi.fn();
    const columns: readonly DataTableColumn<Part>[] = [{ key: "control", header: "Control", cell: () => control }];
    render(
      <DataTable
        label="Parts"
        columns={columns}
        rows={PARTS.slice(0, 1)}
        rowKey={keyOf}
        selection={{ selectedKey: null, onSelect, onOpen }}
      />,
    );
    const cell = within(screen.getByRole("cell"));
    const target = cell.queryByLabelText("control", { selector: "input[aria-label]" }) ?? cell.getByText("control");
    fireEvent.click(target);
    fireEvent.doubleClick(target);
    for (const key of ["Enter", " ", "ArrowDown"]) expect(fireEvent.keyDown(target, { key })).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("redraws only the two rows a change of selection touches", () => {
    const cell = vi.fn((part: Part) => part.name);
    const columns: readonly DataTableColumn<Part>[] = [{ key: "name", header: "Name", cell }];
    const table = (selected: string) => (
      <DataTable
        label="Parts"
        columns={columns}
        rows={PARTS}
        rowKey={keyOf}
        selection={{ selectedKey: selected, onSelect: () => undefined }}
      />
    );
    const view = render(table("a"));
    cell.mockClear();
    view.rerender(table("b"));
    expect(cell.mock.calls.map(([part]) => part.id)).toEqual(["a", "b"]);
  });
});

describe("the focus of the rows", () => {
  const onSelect = vi.fn();
  const DOWEL: Part = { id: "d", name: "Dowel", stock: 1 };
  const table = (groups: readonly DataTableGroup<Part>[], selectedKey: string | null = null) => (
    <StrictMode>
      <button type="button">Elsewhere</button>
      <DataTable label="Parts" columns={COLUMNS} groups={groups} rowKey={keyOf} selection={{ selectedKey, onSelect }} />
    </StrictMode>
  );
  const shelves = (...one: Part[]) => [{ key: "one", heading: "Shelf one", rows: one }];
  const elsewhere = () => screen.getByRole("button", { name: "Elsewhere" });

  afterEach(() => onSelect.mockReset());

  it("goes to the tab stop when its row leaves, choosing nothing", () => {
    const view = render(table(shelves(...PARTS), "b"));
    focusOn("Cam");
    view.rerender(table(shelves(DOWEL, ...PARTS.slice(0, 2)), "b"));
    expect(document.activeElement).toBe(rowOf("Bolt"));
    view.rerender(table(shelves(DOWEL), "b"));
    expect(document.activeElement).toBe(rowOf("Dowel"));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("follows its row to another group", () => {
    const view = render(table(GROUPS));
    focusOn("Bolt");
    view.rerender(
      table([
        { key: "one", heading: "Shelf one", rows: PARTS.slice(0, 1) },
        { key: "two", heading: "Shelf two", rows: PARTS.slice(1) },
      ]),
    );
    expect(document.activeElement).toBe(rowOf("Bolt"));
  });

  it("goes back to the row when a control inside it had it and the row moves", () => {
    const columns: readonly DataTableColumn<Part>[] = [
      { key: "name", header: "Name", cell: (part) => <a href="#x">{part.name}</a> },
    ];
    const linked = (key: string) => (
      <DataTable
        label="Parts"
        columns={columns}
        groups={[{ key, heading: key, rows: PARTS }]}
        rowKey={keyOf}
        selection={{ selectedKey: null, onSelect }}
      />
    );
    const view = render(linked("one"));
    act(() => screen.getByRole("link", { name: "Bolt" }).focus());
    view.rerender(linked("two"));
    expect(document.activeElement).toBe(rowOf("Bolt"));
  });

  it("is not taken from another control", () => {
    const view = render(table(shelves(...PARTS)));
    focusOn("Cam");
    act(() => elsewhere().focus());
    view.rerender(table(shelves(DOWEL)));
    expect(document.activeElement).toBe(elsewhere());
  });

  it("is not taken from a control that grabs it as the row leaves", () => {
    const withField = (hasField: boolean, ...rows: Part[]) => (
      <>
        {hasField ? <input autoFocus aria-label="New name" /> : null}
        <PartsTable rows={rows} selection={{ selectedKey: null, onSelect }} />
      </>
    );
    const view = render(withField(false, ...PARTS));
    focusOn("Cam");
    view.rerender(withField(true, DOWEL));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "New name" }));
  });

  it("is not taken back once it has left the rows", () => {
    const view = render(table(shelves(...PARTS)));
    focusOn("Cam");
    act(() => rowOf("Cam").blur());
    view.rerender(table(shelves(DOWEL)));
    expect(document.activeElement).toBe(document.body);
  });

  it("is left alone when the table runs out of rows, also once they come back", () => {
    const view = render(table(shelves(...PARTS)));
    focusOn("Cam");
    view.rerender(table(shelves()));
    expect(document.activeElement).toBe(document.body);
    view.rerender(table(shelves(...PARTS)));
    expect(document.activeElement).toBe(document.body);
  });

  it("makes the focused row the tab stop, whatever is selected, and only while it has it", () => {
    const handle = createRef<DataTableHandle>();
    render(
      <>
        <button type="button">Elsewhere</button>
        <PartsTable ref={handle} selection={{ selectedKey: "b", onSelect }} />
      </>,
    );
    act(() => void handle.current?.focusRow("c"));
    expect(tabStops()).toEqual([rowOf("Cam")]);
    act(() => elsewhere().focus());
    expect(tabStops()).toEqual([rowOf("Bolt")]);
  });

  it("keeps the tab stop with the focus when the host does not accept a choice made with the arrows", () => {
    render(table(shelves(...PARTS), "a"));
    focusOn("Axle");
    press("Axle", "ArrowDown");
    expect(rowOf("Axle").getAttribute("aria-selected")).toBe("true");
    expect(tabStops()).toEqual([rowOf("Bolt")]);
  });

  it("redraws only the rows whose tab stop changes", () => {
    const cell = vi.fn((part: Part) => part.name);
    const columns: readonly DataTableColumn<Part>[] = [{ key: "name", header: "Name", cell }];
    render(
      <DataTable
        label="Parts"
        columns={columns}
        rows={PARTS}
        rowKey={keyOf}
        selection={{ selectedKey: "a", onSelect }}
      />,
    );
    cell.mockClear();
    focusOn("Cam");
    expect(cell.mock.calls.map(([part]) => part.id)).toEqual(["a", "c"]);
  });
});

describe("bringing the selected row into view", () => {
  const table = (selected: string | null, rows = PARTS) => (
    <StrictMode>
      <PartsTable rows={rows} selection={{ selectedKey: selected, onSelect: () => undefined }} />
    </StrictMode>
  );
  const revealed = () => scrolled.mock.calls.map(([row]) => row);

  it("does so once on arrival, as little as needed and without the focus", () => {
    render(table("b"));
    expect(scrolled).toHaveBeenCalledExactlyOnceWith("Bolt90", { block: "nearest", inline: "nearest" });
    expect(document.activeElement).toBe(document.body);
  });

  it("does so when the selection changes from outside, and not when it only redraws", () => {
    const view = render(table("a"));
    scrolled.mockClear();
    view.rerender(table("a", [...PARTS]));
    expect(revealed()).toEqual([]);
    view.rerender(table("c"));
    expect(revealed()).toEqual(["Cam0"]);
  });

  it("does so when the selected row arrives after the table", () => {
    const view = render(table("c", []));
    view.rerender(table("c"));
    expect(revealed()).toEqual(["Cam0"]);
  });

  it("leaves the list where it is for a row chosen with the pointer", () => {
    render(<Pickable />);
    fireEvent.click(screen.getByText("Cam"));
    expect(rowOf("Cam").getAttribute("aria-selected")).toBe("true");
    expect(revealed()).toEqual([]);
  });

  it("leaves the list where it is when a panel takes the focus in the same draw as a click", () => {
    function WithPanel() {
      const [selected, setSelected] = useState<string | null>(null);
      return (
        <>
          {/* Before the table: its focus lands ahead of the table's own effects. */}
          {selected === null ? null : <input autoFocus aria-label="Note" />}
          <PartsTable selection={{ selectedKey: selected, onSelect: (part) => setSelected(part.id) }} />
        </>
      );
    }
    render(<WithPanel />);
    focusOn("Cam");
    fireEvent.click(screen.getByText("Cam"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Note" }));
    expect(revealed()).toEqual([]);
  });

  it("leaves the list where it is when the host answers a pointer choice later", () => {
    const view = render(table("a"));
    scrolled.mockClear();
    fireEvent.click(screen.getByText("Cam"));
    view.rerender(table("a"));
    view.rerender(table("c"));
    expect(revealed()).toEqual([]);
  });

  it("works where the page cannot scroll", () => {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    render(table("b"));
    expect(rowOf("Bolt").getAttribute("aria-selected")).toBe("true");
  });
});

describe("the table's handle", () => {
  it("focuses a row by its key, choosing nothing, and says whether it could", () => {
    const handle = createRef<DataTableHandle>();
    const onSelect = vi.fn();
    render(<PartsTable ref={handle} selection={{ selectedKey: null, onSelect }} />);
    act(() => expect(handle.current?.focusRow("c")).toBe(true));
    expect(document.activeElement).toBe(rowOf("Cam"));
    expect(handle.current?.focusRow("z")).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("cannot focus a row of a table without selection or checkboxes", () => {
    const handle = createRef<DataTableHandle>();
    render(<PartsTable ref={handle} />);
    expect(handle.current?.focusRow("a")).toBe(false);
  });
});
