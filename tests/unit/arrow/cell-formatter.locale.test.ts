import {
  Binary,
  Bool,
  DateDay,
  DateMillisecond,
  Dictionary,
  DurationSecond,
  Field,
  Float64,
  Int16,
  Int32,
  Int64,
  Int8,
  IntervalYearMonth,
  List,
  makeData,
  makeVector,
  TimeSecond,
  TimeUnit,
  Uint64,
  Utf8,
  vectorFromArray,
  type Vector,
} from "apache-arrow";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CellFormatter } from "../../../src/arrow";
import { decimalVector, timestampVector } from "../../support/test-vectors";

const EXACT_INSTANT_SECONDS = 1782900000n; // 2026-07-01T10:00:00Z
const MADRID_SUMMER_HOUR = "12:00:00"; // UTC+2 on 2026-07-01

describe("CellFormatter locale options", () => {
  it.each([
    ["an empty locale", { locale: "" }],
    ["a malformed locale", { locale: "xx-INVALID-!!" }],
    ["both a bad locale and a bad zone", { locale: "xx-INVALID-!!", timeZone: "Mars/X" }],
  ])("rejects %s with an error that names the locale", (_title, options) => {
    expect(() => new CellFormatter(options)).toThrow(RangeError);
    expect(() => new CellFormatter(options)).toThrow(/locale/i);
  });

  it("rejects an unknown zone with an error that names the zone, not the locale", () => {
    expect(() => new CellFormatter({ locale: "es-ES", timeZone: "Mars/X" })).toThrow(RangeError);
    expect(() => new CellFormatter({ locale: "es-ES", timeZone: "Mars/X" })).toThrow(/time zone.*Mars\/X/);
  });

  it("accepts a valid but unusual locale", () => {
    expect(() => new CellFormatter({ locale: "tlh" })).not.toThrow();
  });

  it.each([
    ["an unknown zone without a locale", { timeZone: "Mars/X" }],
    ["an empty zone without a locale", { timeZone: "" }],
    ["an empty zone with a locale", { locale: "es-ES", timeZone: "" }],
  ])("rejects %s, because options are checked against undefined and not for being falsy", (_title, options) => {
    expect(() => new CellFormatter(options)).toThrow(RangeError);
  });

  describe("without a locale", () => {
    const vectors: [string, Vector][] = [
      ["Int32", vectorFromArray([1234567], new Int32())],
      ["Float64", vectorFromArray([1234.5], new Float64())],
      ["Decimal", decimalVector([1050n], 10, 2)],
      ["Date day", vectorFromArray([new Date(Date.UTC(2026, 6, 1))], new DateDay())],
      ["zoned timestamp", timestampVector([EXACT_INSTANT_SECONDS], TimeUnit.SECOND, "Europe/Madrid")],
      ["Utf8", vectorFromArray(["hola"], new Utf8())],
      ["null", vectorFromArray([null], new Utf8())],
    ];

    it.each(vectors)(
      "gives the same %s cell as a formatter with no options, with or without a valid zone",
      (_type, vector) => {
        const plain = new CellFormatter().format(vector, 0);
        const zoned = new CellFormatter({ timeZone: "Europe/Madrid" }).format(vector, 0);

        expect({
          text: zoned.text,
          fullText: zoned.fullText(),
          kind: zoned.kind,
          isTruncated: zoned.isTruncated,
        }).toEqual({
          text: plain.text,
          fullText: plain.fullText(),
          kind: plain.kind,
          isTruncated: plain.isTruncated,
        });
      },
    );
  });
});

describe("CellFormatter locale precision", () => {
  const SPANISH = { locale: "es-ES" };
  const ENGLISH = { locale: "en-US" };

  const seenIn = (options: { locale: string }, vector: Vector) => {
    const cell = new CellFormatter(options).format(vector, 0);
    return { text: cell.text, kind: cell.kind, fullText: cell.fullText() };
  };

  const numberCases: [string, Vector, string, string, string][] = [
    // [title, vector, seen in es-ES, seen in en-US, exact text]
    ["Int8 positive", vectorFromArray([127], new Int8()), "127", "127", "127"],
    ["Int8 negative", vectorFromArray([-128], new Int8()), "-128", "-128", "-128"],
    ["Int16 positive", vectorFromArray([32767], new Int16()), "32767", "32767", "32767"],
    ["Int16 negative", vectorFromArray([-32768], new Int16()), "-32768", "-32768", "-32768"],
    ["Int32 never grouped", vectorFromArray([1234567], new Int32()), "1234567", "1234567", "1234567"],
    ["Int32 zero", vectorFromArray([0], new Int32()), "0", "0", "0"],
    ["Int32 negative", vectorFromArray([-2147483648], new Int32()), "-2147483648", "-2147483648", "-2147483648"],
    [
      "Int64 beyond 2^53",
      vectorFromArray([9007199254740993n], new Int64()),
      "9007199254740993",
      "9007199254740993",
      "9007199254740993",
    ],
    [
      "Int64 minimum",
      vectorFromArray([-9223372036854775808n], new Int64()),
      "-9223372036854775808",
      "-9223372036854775808",
      "-9223372036854775808",
    ],
    [
      "Int64 maximum",
      vectorFromArray([9223372036854775807n], new Int64()),
      "9223372036854775807",
      "9223372036854775807",
      "9223372036854775807",
    ],
    [
      "Uint64 maximum",
      vectorFromArray([18446744073709551615n], new Uint64()),
      "18446744073709551615",
      "18446744073709551615",
      "18446744073709551615",
    ],
    [
      "Decimal(38, 10) with 38 digits",
      decimalVector([12345678901234567890123456789012345678n], 38, 10),
      "1234567890123456789012345678,9012345678",
      "1234567890123456789012345678.9012345678",
      "1234567890123456789012345678.9012345678",
    ],
    ["Decimal(10, 2) keeps its trailing zero", decimalVector([1050n], 10, 2), "10,50", "10.50", "10.50"],
    ["Decimal(10, 2) zero", decimalVector([0n], 10, 2), "0,00", "0.00", "0.00"],
    ["Decimal(10, 2) negative", decimalVector([-5n], 10, 2), "-0,05", "-0.05", "-0.05"],
    ["Decimal scale zero", decimalVector([42n], 10, 0), "42", "42", "42"],
    ["Decimal negative scale", decimalVector([5n], 10, -2), "500", "500", "500"],
    ["Float 0.1", vectorFromArray([0.1], new Float64()), "0,1", "0.1", "0.1"],
    [
      "Float 1/3",
      vectorFromArray([1 / 3], new Float64()),
      "0,3333333333333333",
      "0.3333333333333333",
      "0.3333333333333333",
    ],
    ["Float 1234.5 never grouped", vectorFromArray([1234.5], new Float64()), "1234,5", "1234.5", "1234.5"],
    ["Float negative zero", vectorFromArray([-0], new Float64()), "0", "0", "0"],
    [
      "Float 1e21 with all its digits",
      vectorFromArray([1e21], new Float64()),
      "1000000000000000000000",
      "1000000000000000000000",
      "1e+21",
    ],
    ["Float 1e-7 written out", vectorFromArray([1e-7], new Float64()), "0,0000001", "0.0000001", "1e-7"],
    [
      "Float 1e-100 at the limit of 100 decimals",
      vectorFromArray([1e-100], new Float64()),
      "0,0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001",
      "0.0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001",
      "1e-100",
    ],
    ["Float NaN", vectorFromArray([Number.NaN], new Float64()), "NaN", "NaN", "NaN"],
    ["Float Infinity", vectorFromArray([Number.POSITIVE_INFINITY], new Float64()), "∞", "∞", "Infinity"],
    ["Float -Infinity", vectorFromArray([Number.NEGATIVE_INFINITY], new Float64()), "-∞", "-∞", "-Infinity"],
    [
      "Dictionary of floats",
      vectorFromArray([1234.5], new Dictionary(new Float64(), new Int32())),
      "1234,5",
      "1234.5",
      "1234.5",
    ],
  ];

  it.each(numberCases)("shows %s in the locale's digits and keeps the exact text", (_title, vector, es, en, exact) => {
    expect(seenIn(SPANISH, vector)).toEqual({ text: es, kind: "number", fullText: exact });
    expect(seenIn(ENGLISH, vector)).toEqual({ text: en, kind: "number", fullText: exact });
  });

  const unformattable: [string, Vector, string][] = [
    ["5e-324 (324 decimals)", vectorFromArray([5e-324], new Float64()), "5e-324"],
    ["-5e-324", vectorFromArray([-5e-324], new Float64()), "-5e-324"],
    ["1.5e-100 (101 decimals)", vectorFromArray([1.5e-100], new Float64()), "1.5e-100"],
    [
      "1.2345678901234566e-90 (106 decimals)",
      vectorFromArray([1.2345678901234566e-90], new Float64()),
      "1.2345678901234566e-90",
    ],
    [
      "a decimal of scale 101",
      decimalVector([1n], 38, 101),
      "0.00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001",
    ],
  ];

  it.each(unformattable)("shows %s with its exact text, which no locale can round", (_title, vector, exact) => {
    expect(seenIn(SPANISH, vector)).toEqual({ text: exact, kind: "number", fullText: exact });
    expect(seenIn(ENGLISH, vector)).toEqual({ text: exact, kind: "number", fullText: exact });
  });

  const nestedCases: [string, Vector, string][] = [
    ["a list of floats", vectorFromArray([[1234.5]], new List(new Field("item", new Float64()))), "[1234.5]"],
    [
      "a list of 64-bit integers",
      vectorFromArray([[9007199254740993n]], new List(new Field("item", new Int64()))),
      '["9007199254740993"]',
    ],
    ["a struct with a float", vectorFromArray([{ amount: 1234.5 }]), '{"amount":1234.5}'],
  ];

  it.each(nestedCases)("leaves %s with its dot, as JSON needs", (_title, vector, json) => {
    expect(seenIn(SPANISH, vector)).toEqual({ text: json, kind: "nested", fullText: json });
  });
});

describe("CellFormatter locale dates and truncation", () => {
  const SPANISH = { locale: "es-ES" };
  const ENGLISH = { locale: "en-US" };
  const MADRID = { locale: "es-ES", timeZone: "Europe/Madrid" };
  const MADRID_ENGLISH = { locale: "en-US", timeZone: "Europe/Madrid" };

  const cellOf = (options: { locale: string; timeZone?: string; maxLength?: number }, vector: Vector) => {
    const cell = new CellFormatter(options).format(vector, 0);
    // Some ICU versions write the space before "PM" as a narrow no-break space.
    return { text: cell.text.replace(/\u202f/g, " "), kind: cell.kind, fullText: cell.fullText() };
  };

  const dateDay = vectorFromArray([new Date(Date.UTC(2026, 6, 1))], new DateDay());

  it.each([
    ["no zone", SPANISH, "1 jul 2026"],
    ["Pacific/Honolulu, which is a day behind UTC", { locale: "es-ES", timeZone: "Pacific/Honolulu" }, "1 jul 2026"],
    ["Asia/Tokyo, which is ahead of UTC", { locale: "es-ES", timeZone: "Asia/Tokyo" }, "1 jul 2026"],
  ])("shows a day-unit date on the same day with %s", (_title, options, seen) => {
    expect(cellOf(options, dateDay)).toEqual({ text: seen, kind: "temporal", fullText: "2026-07-01" });
  });

  it("shows a day-unit date in English", () => {
    expect(cellOf(ENGLISH, dateDay).text).toBe("Jul 1, 2026");
  });

  it("shows a millisecond-unit date as UTC wall-clock time, whatever the zone", () => {
    const vector = vectorFromArray([new Date(Date.UTC(2026, 6, 1, 10, 0, 0))], new DateMillisecond());

    expect(cellOf(MADRID, vector)).toEqual({
      text: "1 jul 2026, 10:00:00",
      kind: "temporal",
      fullText: "2026-07-01T10:00:00.000Z",
    });
    expect(cellOf(ENGLISH, vector).text).toBe("Jul 1, 2026, 10:00:00 AM");
  });

  const zonedUnits: [string, TimeUnit, bigint, string][] = [
    ["seconds", TimeUnit.SECOND, EXACT_INSTANT_SECONDS, "2026-07-01T10:00:00Z"],
    ["milliseconds", TimeUnit.MILLISECOND, EXACT_INSTANT_SECONDS * 1000n, "2026-07-01T10:00:00.000Z"],
    ["microseconds", TimeUnit.MICROSECOND, EXACT_INSTANT_SECONDS * 1_000_000n + 123456n, "2026-07-01T10:00:00.123456Z"],
    [
      "nanoseconds",
      TimeUnit.NANOSECOND,
      EXACT_INSTANT_SECONDS * 1_000_000_000n + 123456789n,
      "2026-07-01T10:00:00.123456789Z",
    ],
  ];

  it.each(zonedUnits)(
    "shows a zoned timestamp in %s in the requested zone and keeps its exact UTC text",
    (_unit, unit, raw, exact) => {
      const vector = timestampVector([raw], unit, "UTC");

      expect(cellOf(MADRID, vector)).toEqual({
        text: `1 jul 2026, ${MADRID_SUMMER_HOUR}`,
        kind: "temporal",
        fullText: exact,
      });
      expect(cellOf(MADRID_ENGLISH, vector).text).toBe("Jul 1, 2026, 12:00:00 PM");
    },
  );

  it("shows a zoned timestamp in UTC when no zone is requested", () => {
    const vector = timestampVector([EXACT_INSTANT_SECONDS], TimeUnit.SECOND, "Europe/Madrid");

    expect(cellOf(SPANISH, vector).text).toBe("1 jul 2026, 10:00:00");
  });

  it("keeps a zone-less timestamp where it is, whatever the zone, with no Z", () => {
    const vector = timestampVector([EXACT_INSTANT_SECONDS * 1000n], TimeUnit.MILLISECOND);

    expect(cellOf(MADRID, vector)).toEqual({
      text: "1 jul 2026, 10:00:00",
      kind: "temporal",
      fullText: "2026-07-01T10:00:00.000",
    });
    expect(cellOf(MADRID_ENGLISH, vector).text).toBe("Jul 1, 2026, 10:00:00 AM");
  });

  const beforeEpoch: [string, TimeUnit, bigint, string][] = [
    ["-1 nanosecond", TimeUnit.NANOSECOND, -1n, "1969-12-31T23:59:59.999999999Z"],
    ["-1 microsecond", TimeUnit.MICROSECOND, -1n, "1969-12-31T23:59:59.999999Z"],
    ["-1500 microseconds", TimeUnit.MICROSECOND, -1500n, "1969-12-31T23:59:59.998500Z"],
  ];

  it.each(beforeEpoch)("rounds %s down into the previous second and keeps its fraction", (_title, unit, raw, exact) => {
    const vector = timestampVector([raw], unit, "UTC");

    expect(cellOf(SPANISH, vector)).toEqual({ text: "31 dic 1969, 23:59:59", kind: "temporal", fullText: exact });
  });

  it("rounds a millisecond before the epoch to the previous second", () => {
    const vector = vectorFromArray([new Date(-1)], new DateMillisecond());

    expect(cellOf(SPANISH, vector).text).toBe("31 dic 1969, 23:59:59");
  });

  const outOfRange: [string, Vector][] = [
    ["a date", makeVector(makeData({ type: new DateDay(), length: 1, data: Int32Array.of(2_000_000_000) }))],
    ["a timestamp", timestampVector([10_000_000_000_000n], TimeUnit.SECOND, "UTC")],
  ];

  it.each(outOfRange)("degrades %s the environment cannot represent to a question mark", (_title, vector) => {
    expect(cellOf(MADRID, vector)).toEqual({ text: "?", kind: "unknown", fullText: "?" });
  });

  const untouched: [string, Vector][] = [
    ["Time", vectorFromArray([3600], new TimeSecond())],
    ["Duration", vectorFromArray([90n], new DurationSecond())],
    ["Interval", vectorFromArray([Int32Array.of(14)], new IntervalYearMonth())],
    ["Utf8", vectorFromArray(["hola"], new Utf8())],
    ["Bool", vectorFromArray([true], new Bool())],
    ["Binary", vectorFromArray([Uint8Array.of(1, 255)], new Binary())],
    ["null", vectorFromArray([null], new Utf8())],
  ];

  it.each(untouched)("leaves %s unchanged even with a locale", (_type, vector) => {
    const plain = new CellFormatter().format(vector, 0);
    const localized = new CellFormatter(MADRID).format(vector, 0);

    expect({ text: localized.text, kind: localized.kind, fullText: localized.fullText() }).toEqual({
      text: plain.text,
      kind: plain.kind,
      fullText: plain.fullText(),
    });
  });

  describe("fullText", () => {
    const floats = vectorFromArray([1234.5], new Float64());

    it("is the exact text for a cell that is not cut", () => {
      const cell = new CellFormatter({ locale: "es-ES" }).format(floats, 0);

      expect(cell).toMatchObject({ text: "1234,5", isTruncated: false });
      expect(cell.fullText()).toBe("1234.5");
    });

    it("is the exact text for a cell that is cut", () => {
      const cell = new CellFormatter({ locale: "es-ES", maxLength: 3 }).format(floats, 0);

      expect(cell).toMatchObject({ text: "123…", isTruncated: true });
      expect(cell.fullText()).toBe("1234.5");
    });

    it("decides truncation on the text that is shown, when it is longer than the exact text", () => {
      const cell = new CellFormatter({ locale: "es-ES", maxLength: 5 }).format(
        vectorFromArray([1e-7], new Float64()),
        0,
      );

      expect(cell).toMatchObject({ text: "0,000…", isTruncated: true });
      expect(cell.fullText()).toBe("1e-7");
    });

    it("decides truncation on the text that is shown, when it is shorter than the exact text", () => {
      const infinity = vectorFromArray([Number.POSITIVE_INFINITY], new Float64());
      const cell = new CellFormatter({ locale: "es-ES", maxLength: 5 }).format(infinity, 0);

      expect(cell).toMatchObject({ text: "∞", isTruncated: false });
      expect(cell.fullText()).toBe("Infinity");
    });
  });
});

describe("CellFormatter and the machine's zone (SC-004)", () => {
  const originalZone = process.env.TZ;

  afterEach(() => {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  });

  const instant = EXACT_INSTANT_SECONDS * 1000n;
  const madrid = { locale: "es-ES", timeZone: "Europe/Madrid" };

  it.each(["UTC", "America/New_York", "Asia/Tokyo"])(
    "shows the same cells when the machine is in %s",
    (machineZone) => {
      process.env.TZ = machineZone;
      const formatter = new CellFormatter(madrid);
      const textOf = (vector: Vector) => formatter.format(vector, 0).text;

      expect([
        textOf(timestampVector([instant], TimeUnit.MILLISECOND, "UTC")),
        textOf(timestampVector([instant], TimeUnit.MILLISECOND)),
        textOf(vectorFromArray([new Date(Date.UTC(2026, 6, 1))], new DateDay())),
        textOf(vectorFromArray([new Date(Date.UTC(2026, 6, 1, 10))], new DateMillisecond())),
      ]).toEqual(["1 jul 2026, 12:00:00", "1 jul 2026, 10:00:00", "1 jul 2026", "1 jul 2026, 10:00:00"]);
    },
  );

  it.each(["UTC", "America/New_York", "Asia/Tokyo"])(
    "shows a zoned timestamp in UTC by default when the machine is in %s",
    (machineZone) => {
      process.env.TZ = machineZone;
      const vector = timestampVector([instant], TimeUnit.MILLISECOND, "Europe/Madrid");

      expect(new CellFormatter({ locale: "es-ES" }).format(vector, 0).text).toBe("1 jul 2026, 10:00:00");
    },
  );
});

describe("CellFormatter locale cost", () => {
  afterEach(() => vi.restoreAllMocks());

  const rows = 1000;
  const integers = vectorFromArray(
    Array.from({ length: rows }, (_, index) => index),
    new Int32(),
  );
  const floats = vectorFromArray(
    Array.from({ length: rows }, (_, index) => index + 0.5),
    new Float64(),
  );
  const days = vectorFromArray(
    Array.from({ length: rows }, (_, index) => new Date(Date.UTC(2026, 0, 1 + index))),
    new DateDay(),
  );
  const instants = timestampVector(
    Array.from({ length: rows }, (_, index) => EXACT_INSTANT_SECONDS + BigInt(index)),
    TimeUnit.SECOND,
    "UTC",
  );
  const wallClocks = timestampVector(
    Array.from({ length: rows }, (_, index) => EXACT_INSTANT_SECONDS + BigInt(index)),
    TimeUnit.SECOND,
  );

  const spyOnIntl = () => ({
    numbers: vi.spyOn(Intl, "NumberFormat"),
    dates: vi.spyOn(Intl, "DateTimeFormat"),
  });

  it("builds nothing without a locale", () => {
    const { numbers, dates } = spyOnIntl();

    const formatter = new CellFormatter();
    for (const vector of [integers, floats, days, instants]) formatter.format(vector, 0);

    expect([numbers.mock.calls.length, dates.mock.calls.length]).toEqual([0, 0]);
  });

  it.each([
    ["UTC", 2],
    ["Europe/Madrid", 3],
  ])("builds one number formatter and, with the zone %s, %i date formatters", (timeZone, dateFormatters) => {
    const { numbers, dates } = spyOnIntl();

    new CellFormatter({ locale: "es-ES", timeZone });

    expect([numbers.mock.calls.length, dates.mock.calls.length]).toEqual([1, dateFormatters]);
  });

  it("builds its Intl formatters once, however many cells it formats", () => {
    const { numbers, dates } = spyOnIntl();
    const formatter = new CellFormatter({ locale: "es-ES", timeZone: "Europe/Madrid" });
    const vectors = [integers, floats, days, instants, wallClocks];
    for (const vector of vectors) formatter.format(vector, 0);
    const afterOneCell = [numbers.mock.calls.length, dates.mock.calls.length];

    for (const vector of vectors) for (let index = 1; index < rows; index++) formatter.format(vector, index);

    expect([numbers.mock.calls.length, dates.mock.calls.length]).toEqual(afterOneCell);
  });

  it("builds one more number formatter per decimal scale, and none per cell", () => {
    const { numbers } = spyOnIntl();
    const formatter = new CellFormatter({ locale: "es-ES" });
    const scaleTwo = decimalVector(
      Array.from({ length: rows }, (_, index) => BigInt(index)),
      10,
      2,
    );
    const scaleFour = decimalVector(
      Array.from({ length: rows }, (_, index) => BigInt(index)),
      10,
      4,
    );
    const afterConstruction = numbers.mock.calls.length;

    formatter.format(scaleTwo, 0);
    expect(numbers.mock.calls).toHaveLength(afterConstruction + 1);
    formatter.format(scaleFour, 0);
    expect(numbers.mock.calls).toHaveLength(afterConstruction + 2);

    for (let index = 1; index < rows; index++) {
      formatter.format(scaleTwo, index);
      formatter.format(scaleFour, index);
    }
    expect(numbers.mock.calls).toHaveLength(afterConstruction + 2);
  });

  it.each([
    ["scale zero", decimalVector([42n], 10, 0)],
    ["a negative scale", decimalVector([42n], 10, -2)],
    ["scale 101, which Intl cannot show without rounding", decimalVector([42n], 38, 101)],
  ])("builds no number formatter for a decimal of %s", (_title, vector) => {
    const { numbers } = spyOnIntl();
    const formatter = new CellFormatter({ locale: "es-ES" });
    const afterConstruction = numbers.mock.calls.length;

    formatter.format(vector, 0);

    expect(numbers.mock.calls).toHaveLength(afterConstruction);
  });
});
