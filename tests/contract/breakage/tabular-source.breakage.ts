import type { CellValue, DataColumn, TabularSnapshot } from "../../../src/data";
import { JsonTable } from "../../../src/data";
import { describeTabularSourceContract } from "../../../src/testing/vitest";

/** Shows its columns before any result has started. */
class EagerColumnsSource extends JsonTable {
  private readonly declared: readonly DataColumn[];

  constructor(options: ConstructorParameters<typeof JsonTable>[0]) {
    super(options);
    this.declared = options.columns.map(({ name, type, isNullable = true }) => ({ name, type, isNullable }));
  }

  override get columns(): readonly DataColumn[] {
    return this.declared;
  }
}

/** Says every column may be null. */
class AllNullableSource extends JsonTable {
  private described: readonly DataColumn[] = [];
  private original: readonly DataColumn[] = [];

  override get columns(): readonly DataColumn[] {
    if (this.original !== super.columns) {
      this.original = super.columns;
      this.described = super.columns.map((column) => ({ ...column, isNullable: true }));
    }
    return this.described;
  }
}

/** Passes the exact text of a number through a double. */
class RoundingSource extends JsonTable {
  override cell(row: number, column: number): CellValue {
    const cell = super.cell(row, column);
    return cell.kind === "number" ? { ...cell, fullText: () => String(Number(cell.fullText())) } : cell;
  }
}

/** Places a null at zero. */
class NullIsZeroSource extends JsonTable {
  override numberAt(row: number, column: number): number | null {
    return super.cell(row, column).kind === "null" ? 0 : super.numberAt(row, column);
  }
}

/** Gives NaN as a position. */
class NotANumberSource extends JsonTable {
  override numberAt(row: number, column: number): number | null {
    return super.cell(row, column).text === "NaN" ? Number.NaN : super.numberAt(row, column);
  }
}

/** Drops the rows of a result that was cut short. */
class ForgetsPartialSource extends JsonTable {
  override close(reason: "complete" | "incomplete"): void {
    if (reason === "incomplete") this.open();
    super.close(reason);
  }
}

/** Goes on with the previous rows when a new result opens. */
class KeepsRowsOnOpenSource extends JsonTable {
  private hasOpened = false;

  override open(): void {
    if (!this.hasOpened) super.open();
    this.hasOpened = true;
  }
}

/** Hands the same columns to every result, so a view goes on with what it showed of the previous one. */
class SharedColumnsSource extends JsonTable {
  private shared: readonly DataColumn[] = [];

  override get columns(): readonly DataColumn[] {
    if (this.shared.length === 0) this.shared = super.columns;
    return this.shared;
  }
}

/** Builds a new snapshot on every call, which sends React into a loop. */
class NewSnapshotSource extends JsonTable {
  override getSnapshot(): TabularSnapshot {
    return { ...super.getSnapshot() };
  }
}

/** Never lets a listener go. */
class ClingySource extends JsonTable {
  override subscribe(listener: () => void): () => void {
    super.subscribe(listener);
    return () => undefined;
  }
}

/** Answers an empty cell for whatever does not exist. */
class LenientRangeSource extends JsonTable {
  override cell(row: number, column: number): CellValue {
    try {
      return super.cell(row, column);
    } catch {
      return { text: "", kind: "text", isTruncated: false, fullText: () => "" };
    }
  }
}

for (const Source of [
  EagerColumnsSource,
  AllNullableSource,
  RoundingSource,
  NullIsZeroSource,
  NotANumberSource,
  ForgetsPartialSource,
  KeepsRowsOnOpenSource,
  SharedColumnsSource,
  NewSnapshotSource,
  ClingySource,
  LenientRangeSource,
]) {
  describeTabularSourceContract(Source.name, (columns) => {
    const source = new Source({ columns });
    return {
      source,
      open: () => source.open(),
      append: (rows) => source.append(rows),
      close: (reason) => source.close(reason),
    };
  });
}
