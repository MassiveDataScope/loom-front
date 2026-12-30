import { describe, expect, it } from "vitest";
import {
  CsvDocument,
  JsonTable,
  type CsvOptions,
  type JsonColumn,
  type JsonRow,
  type TabularSource,
} from "../../../src/data";
import { ArrowHarness, JsonHarness } from "../../support/tabular-harness";

const BOM = "\uFEFF";

class Written {
  /** The file as written, byte order mark included: `Blob.text()` would drop it. */
  static async textOf(source: TabularSource, options?: CsvOptions): Promise<string> {
    const bytes = await CsvDocument.of(source, options).toBlob().arrayBuffer();
    return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  }
}

const SOURCES = [
  ["JsonTable", (columns: readonly JsonColumn[]) => new JsonHarness(columns)],
  ["ResultBuffer", (columns: readonly JsonColumn[]) => new ArrowHarness(columns)],
] as const;

describe("a column with a label", () => {
  it("shows it on screen only: the file keeps the name", async () => {
    const source = new JsonTable({ columns: [{ name: "stock_qty", type: "int64", label: "In stock" }] });
    source.open();
    source.append([{ stock_qty: 4 }]);

    expect(source.columns[0]).toMatchObject({ name: "stock_qty", label: "In stock" });
    expect(await Written.textOf(source)).toBe(`${BOM}stock_qty\r\n4\r\n`);
  });
});

describe.each(SOURCES)("CsvDocument of a %s", (_, harnessFor) => {
  function sourceOf(columns: readonly JsonColumn[], rows: readonly JsonRow[]): TabularSource {
    const harness = harnessFor(columns);
    harness.open();
    if (rows.length > 0) harness.append(rows);
    harness.close("complete");
    return harness.source;
  }

  const textColumns: readonly JsonColumn[] = [
    { name: "a", type: "utf8" },
    { name: "b", type: "utf8" },
  ];

  it("writes a byte order mark, a header and CRLF rows, and says how many rows it holds", async () => {
    const source = sourceOf(textColumns, [
      { a: "x", b: "y" },
      { a: "z", b: "w" },
    ]);
    expect(await Written.textOf(source)).toBe(`${BOM}a,b\r\nx,y\r\nz,w\r\n`);
    expect(CsvDocument.of(source).rowCount).toBe(2);
    expect(CsvDocument.of(source).toBlob().type).toBe("text/csv;charset=utf-8");
  });

  it("leaves the byte order mark out when asked", async () => {
    const source = sourceOf(textColumns, [{ a: "x", b: "y" }]);
    expect(await Written.textOf(source, { hasByteOrderMark: false })).toBe("a,b\r\nx,y\r\n");
  });

  it("tells a null, an empty field, from an empty text, two quotes, and from the word NULL", async () => {
    const source = sourceOf(textColumns, [
      { a: null, b: "" },
      { a: "NULL", b: null },
    ]);
    expect(await Written.textOf(source)).toBe(`${BOM}a,b\r\n,""\r\nNULL,\r\n`);
  });

  it("quotes a separator, a quote doubled, and line breaks", async () => {
    const source = sourceOf(textColumns, [
      { a: "one,two", b: 'say "hi"' },
      { a: "line\nfeed", b: "carriage\rreturn" },
    ]);
    expect(await Written.textOf(source)).toBe(
      `${BOM}a,b\r\n"one,two","say ""hi"""\r\n"line\nfeed","carriage\rreturn"\r\n`,
    );
  });

  it.each([
    [";", `a;b\r\n"x;y";one,two\r\n`],
    ["\t", `a\tb\r\nx;y\tone,two\r\n`],
  ] as const)("separates with %j and quotes by that separator only", async (separator, written) => {
    const source = sourceOf(textColumns, [{ a: "x;y", b: "one,two" }]);
    expect(await Written.textOf(source, { separator, hasByteOrderMark: false })).toBe(written);
  });

  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\tcmd", "\rcmd", "\ncmd", "＝1", "＋1", "－1", "＠SUM(A1)"])(
    "defuses a text cell that starts a formula: %j",
    async (value) => {
      const source = sourceOf([{ name: "a", type: "utf8" }], [{ a: value }]);
      expect(await Written.textOf(source, { hasByteOrderMark: false })).toBe(`a\r\n"'${value}"\r\n`);
    },
  );

  it("defuses a header too, and doubles the quotes of a formula", async () => {
    const source = sourceOf([{ name: "=cmd", type: "utf8" }], [{ "=cmd": '=HYPERLINK("x")' }]);
    expect(await Written.textOf(source, { hasByteOrderMark: false })).toBe(`"'=cmd"\r\n"'=HYPERLINK(""x"")"\r\n`);
  });

  it("leaves negative numbers as they are", async () => {
    const source = sourceOf(
      [
        { name: "i", type: "int64" },
        { name: "f", type: "float64" },
        { name: "d", type: "decimal" },
      ],
      [{ i: "-5", f: -2.5, d: "-0.50" }],
    );
    expect(await Written.textOf(source, { hasByteOrderMark: false })).toBe("i,f,d\r\n-5,-2.5,-0.50\r\n");
  });

  it("writes 64-bit integers and decimals exactly", async () => {
    const source = sourceOf(
      [
        { name: "i", type: "int64" },
        { name: "d", type: "decimal" },
      ],
      [{ i: "9223372036854775807", d: "123456789012345678.90" }],
    );
    expect(await Written.textOf(source, { hasByteOrderMark: false })).toBe(
      "i,d\r\n9223372036854775807,123456789012345678.90\r\n",
    );
  });

  it("writes whole a text the screen shortens", async () => {
    const long = "x".repeat(1000);
    const source = sourceOf([{ name: "a", type: "utf8" }], [{ a: long }]);
    expect(source.cell(0, 0).isTruncated).toBe(true);
    expect(await Written.textOf(source, { hasByteOrderMark: false })).toBe(`a\r\n${long}\r\n`);
  });

  it("writes only the header for a result with no rows", async () => {
    expect(await Written.textOf(sourceOf(textColumns, []), { hasByteOrderMark: false })).toBe("a,b\r\n");
  });

  it("holds the rows there were when it was made, however the source goes on", async () => {
    const harness = harnessFor([{ name: "a", type: "utf8" }]);
    harness.open();
    harness.append([{ a: "first" }]);
    const document = CsvDocument.of(harness.source, { hasByteOrderMark: false });
    harness.append([{ a: "later" }]);
    expect(document.rowCount).toBe(1);
    expect(await document.toBlob().text()).toBe("a\r\nfirst\r\n");
  });
});

describe("CsvDocument of localized cells", () => {
  it("writes the exact value with a decimal point, not the localized one", async () => {
    const harness = new JsonHarness([{ name: "d", type: "decimal" }], { locale: "es-ES" });
    harness.open();
    harness.append([{ d: "1234.50" }]);
    expect(harness.source.cell(0, 0).text).toContain(",");
    expect(await Written.textOf(harness.source, { hasByteOrderMark: false })).toBe("d\r\n1234.50\r\n");
  });

  it("is empty but for its mark without columns", async () => {
    const harness = new JsonHarness([{ name: "a", type: "utf8" }]);
    expect(await Written.textOf(harness.source)).toBe(BOM);
  });
});
