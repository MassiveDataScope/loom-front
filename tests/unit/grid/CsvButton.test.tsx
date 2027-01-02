// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JsonTable, LiveTable } from "../../../src/data";
import { CsvButton } from "../../../src/grid";
import { GRID_STATUS_KINDS } from "../../../src/grid/shown-status";

const PARTIAL = "Partial data: the file is not the whole answer";

/** A table of one person, the button that downloads it, and the file it saved. */
class Fixture {
  static openTable(): JsonTable {
    const table = new JsonTable({ columns: [{ name: "name", type: "utf8" }] });
    table.open();
    table.append([{ name: "Ana" }]);
    return table;
  }

  static completeTable(): JsonTable {
    const table = Fixture.openTable();
    table.close("complete");
    return table;
  }

  static button(): HTMLElement {
    return screen.getByRole("button", { name: "Download CSV" });
  }

  static async savedText(): Promise<string | undefined> {
    vi.useRealTimers();
    return blobs[0]?.text();
  }
}

/** What the browser was asked to save, the blobs behind the URLs, and the URLs freed. */
let saved: { name: string; href: string }[];
let blobs: Blob[];
let revoked: string[];

beforeEach(() => {
  vi.useFakeTimers();
  saved = [];
  blobs = [];
  revoked = [];
  URL.createObjectURL = (blob) => `blob:test/${blobs.push(blob as Blob)}`;
  URL.revokeObjectURL = (url) => void revoked.push(url);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, href: this.href });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CsvButton", () => {
  it("saves the rows the source holds when pressed, then frees the URL", async () => {
    const table = Fixture.openTable();
    render(<CsvButton source={table} fileName="people" />);
    act(() => table.append([{ name: "Luis" }]));
    fireEvent.click(Fixture.button());

    expect(saved).toEqual([{ name: "people.csv", href: "blob:test/1" }]);
    // Safari takes the file later than the press.
    vi.advanceTimersByTime(30_000);
    expect(revoked).toEqual([]);
    vi.runAllTimers();
    expect(revoked).toEqual(["blob:test/1"]);
    expect(await Fixture.savedText()).toBe("name\r\nAna\r\nLuis\r\n");
  });

  it.each(["people.csv", "People.CSV"])("keeps the name %s as it is", (fileName) => {
    render(<CsvButton source={Fixture.completeTable()} fileName={fileName} />);
    fireEvent.click(Fixture.button());
    expect(saved[0]?.name).toBe(fileName);
  });

  it("passes its options to the file", async () => {
    const table = new JsonTable({
      columns: [
        { name: "a", type: "utf8" },
        { name: "b", type: "utf8" },
      ],
    });
    table.open();
    table.append([{ a: "x", b: "y" }]);
    render(<CsvButton source={table} fileName="a" options={{ separator: ";" }} />);
    fireEvent.click(Fixture.button());
    expect(await Fixture.savedText()).toBe("a;b\r\nx;y\r\n");
  });

  it.each(GRID_STATUS_KINDS.filter((kind) => kind !== "complete" && kind !== "idle"))(
    "says before being pressed that a %s answer is partial, and still downloads it",
    (kind) => {
      render(<CsvButton source={Fixture.openTable()} status={{ kind }} fileName="a" />);
      const note = screen.getByText(PARTIAL);
      expect(Fixture.button().getAttribute("aria-describedby")).toBe(note.id);
      expect(Fixture.button().getAttribute("aria-disabled")).toBeNull();
      fireEvent.click(Fixture.button());
      expect(saved).toHaveLength(1);
    },
  );

  it("says nothing of a complete answer", () => {
    render(<CsvButton source={Fixture.completeTable()} status={{ kind: "complete" }} fileName="a" />);
    expect(screen.queryByText(PARTIAL)).toBeNull();
    expect(Fixture.button().getAttribute("aria-describedby")).toBeNull();
  });

  it.each(["incomplete", "failed"] as const)("believes a %s source over a host that says complete", (ending) => {
    const table = Fixture.openTable();
    if (ending === "failed") expect(() => table.append([{ name: 1 }])).toThrow();
    else table.close("incomplete");
    render(<CsvButton source={table} status={{ kind: "complete" }} fileName="a" />);
    expect(screen.getByText(PARTIAL)).toBeTruthy();
  });

  it("believes a source whose rows still arrive over a host that says complete", () => {
    render(<CsvButton source={Fixture.openTable()} status={{ kind: "complete" }} fileName="people" />);
    expect(screen.getByText(PARTIAL)).toBeDefined();
  });

  it("says so when the first rows have already left a live table", () => {
    const table = new LiveTable({ columns: [{ name: "name", type: "utf8" }], maxRows: 1 });
    table.open();
    table.append([{ name: "Ana" }, { name: "Luis" }]);
    table.close("complete");
    render(<CsvButton source={table} fileName="people" />);
    expect(screen.getByText(PARTIAL)).toBeDefined();
  });

  it("saves nothing of a source thrown away while it is on screen", () => {
    const table = Fixture.completeTable();
    const buffer = Object.create(table, { columns: { get: () => (isGone ? [] : table.columns) } }) as JsonTable;
    let isGone = false;
    render(<CsvButton source={buffer} fileName="people" />);
    isGone = true;
    fireEvent.click(Fixture.button());
    expect(saved).toEqual([]);
  });

  it("without a status, reads it from the source and follows it", () => {
    const table = Fixture.openTable();
    render(<CsvButton source={table} fileName="a" />);
    expect(screen.getByText(PARTIAL)).toBeTruthy();
    act(() => table.close("complete"));
    expect(screen.queryByText(PARTIAL)).toBeNull();
  });

  it.each([
    ["an idle source", new JsonTable({ columns: [{ name: "name", type: "utf8" }] }), undefined],
    ["an idle host", Fixture.completeTable(), { kind: "idle" } as const],
    ["a source without columns", new JsonTable({ columns: [] }), { kind: "complete" } as const],
  ])("cannot be used with %s", (_, source, status) => {
    render(<CsvButton source={source} status={status} fileName="a" />);
    expect(Fixture.button().getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByText(PARTIAL)).toBeNull();
    fireEvent.click(Fixture.button());
    expect(saved).toEqual([]);
  });

  it("speaks with the host's labels", () => {
    render(
      <CsvButton source={Fixture.openTable()} fileName="a" labels={{ download: "Descargar", partial: "Parcial" }} />,
    );
    expect(screen.getByRole("button", { name: "Descargar" })).toBeTruthy();
    expect(screen.getByText("Parcial")).toBeTruthy();
  });
});
