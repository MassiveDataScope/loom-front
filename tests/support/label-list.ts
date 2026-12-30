/** What stands for each parameter of a label that is a function, as the guides write them. */
const SAMPLES: Readonly<Record<string, string | number | boolean>> = {
  announced: "April: 4",
  column: "price",
  count: 3,
  detail: "3 rows",
  duration: "2 min",
  end: "10:02",
  first: 1,
  from: 0,
  includesTo: false,
  last: 50,
  max: "9",
  maxBytes: 5_000_000,
  milliseconds: 90_000,
  min: "1",
  minutes: 3,
  name: "list.csv",
  percent: 25,
  range: "1 – 9",
  row: 2,
  rows: 2,
  series: "Sales",
  share: "25%",
  start: "10:00",
  title: "Saved",
  to: 10,
  toneLabel: "Info",
  total: 120,
  value: 12,
  x: "April",
  xName: "Month",
};

/** The words of one `DEFAULT_*_LABELS`, as a guide lists them: each key and what it says by default. */
export class LabelList {
  constructor(private readonly labels: object) {}

  /** A nested key is written with a dot, and one that is a function with the sample it is called with. */
  get rows(): (readonly [key: string, text: string])[] {
    return Object.entries(this.labels).flatMap(([key, value]) => this.rowsOf(key, value));
  }

  private rowsOf(key: string, value: unknown): (readonly [string, string])[] {
    if (typeof value === "string") return [[key, value]];
    if (typeof value === "function") return [this.calledRow(key, value as (...args: unknown[]) => string)];
    return new LabelList(value as object).rows.map(([nested, text]) => [`${key}.${nested}`, text] as const);
  }

  private calledRow(key: string, label: (...args: unknown[]) => string): readonly [string, string] {
    const [, written = ""] = /^[^(]*\(([^)]*)\)/.exec(label.toString()) ?? [];
    const args = written
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => {
        const sample = SAMPLES[name];
        if (sample === undefined) throw new Error(`No sample for the parameter "${name}" of the label "${key}"`);
        return sample;
      });
    return [`${key}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`, label(...args)];
  }
}
