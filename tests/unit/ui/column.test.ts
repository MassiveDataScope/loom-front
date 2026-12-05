import { describe, expect, it } from "vitest";
import { Column, ColumnType, TYPE_FAMILIES } from "../../../src/ui/column";

describe("ColumnType.parse(…).family", () => {
  it.each([
    // pyarrow spelling (the catalog API) and Arrow JS spelling (a query result) of the same types
    ["int64", "integer"],
    ["Int64", "integer"],
    ["uint8", "integer"],
    ["Uint16", "integer"],
    ["double", "decimal"],
    ["float", "decimal"],
    ["Float64", "decimal"],
    ["decimal128(18, 2)", "decimal"],
    ["Decimal[18e+2]", "decimal"],
    ["string", "text"],
    ["large_string", "text"],
    ["Utf8", "text"],
    ["LargeUtf8", "text"],
    ["timestamp[us, tz=UTC]", "temporal"],
    ["Timestamp<MICROSECOND, UTC>", "temporal"],
    ["date32[day]", "temporal"],
    ["Date32<DAY>", "temporal"],
    ["time64[us]", "temporal"],
    ["duration[ms]", "temporal"],
    ["Interval<YEAR_MONTH>", "temporal"],
    ["bool", "boolean"],
    ["Bool", "boolean"],
    ["binary", "nested"],
    ["list<item: int64>", "nested"],
    ["List<Int64>", "nested"],
    ["struct<a: string>", "nested"],
    ["Map<Utf8, Int64>", "nested"],
    ["FixedSizeBinary[16]", "nested"],
  ] as const)("%s → %s", (type, family) => {
    expect(ColumnType.parse(type).family).toBe(family);
  });

  it("classifies a dictionary by the values it encodes", () => {
    expect(ColumnType.parse("Dictionary<Int32, Utf8>").family).toBe("text");
    expect(ColumnType.parse("dictionary<values=string, indices=int32, ordered=0>").family).toBe("text");
  });

  it("falls back to nested for a type it does not know, never to a misleading scalar", () => {
    expect(ColumnType.parse("geometry").family).toBe("nested");
    expect(ColumnType.parse("").family).toBe("nested");
  });
});

describe("Column.isIdentifier", () => {
  it.each([
    ["id", true],
    ["customer_id", true],
    ["sku_code", true],
    ["amount", false],
    ["price_id", true],
    ["quantity", false],
  ] as const)("%s → %s", (name, identifier) => {
    expect(new Column(name, ColumnType.parse("int64")).isIdentifier).toBe(identifier);
  });
});

describe("ColumnType.isSameFamily", () => {
  it("compares families, not spellings", () => {
    expect(ColumnType.parse("int64").isSameFamily(ColumnType.parse("Uint16"))).toBe(true);
    expect(ColumnType.parse("Dictionary<Int32, Utf8>").isSameFamily(ColumnType.parse("string"))).toBe(true);
    expect(ColumnType.parse("int64").isSameFamily(ColumnType.parse("double"))).toBe(false);
  });

  it("keeps the spelling it was parsed from", () => {
    expect(ColumnType.parse("Timestamp<MICROSECOND, UTC>").text).toBe("Timestamp<MICROSECOND, UTC>");
  });

  it("offers every family as a closed vocabulary", () => {
    expect(TYPE_FAMILIES).toEqual(["integer", "decimal", "text", "temporal", "boolean", "nested"]);
  });
});

describe("Column.alignment", () => {
  it.each([
    ["amount", "int64", "end"],
    ["price", "decimal128(18, 2)", "end"],
    ["ratio", "double", "end"],
    ["customer_id", "int64", "start"],
    ["sku_code", "Decimal[18e+2]", "start"],
    ["name", "string", "start"],
    ["created_at", "timestamp[us]", "start"],
    ["active", "bool", "start"],
  ] as const)("%s (%s) → %s", (name, type, alignment) => {
    expect(new Column(name, ColumnType.parse(type)).alignment).toBe(alignment);
  });
});
