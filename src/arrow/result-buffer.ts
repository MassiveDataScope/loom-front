import type { Data, RecordBatch, Schema, Vector } from "apache-arrow";
import type { CellValue } from "../data/cell-value.js";
import type { DataColumn, TabularCompleteness, TabularSource } from "../data/tabular-source.js";
import { CellFormatter } from "./cell-formatter.js";

export const DEFAULT_BUDGET_BYTES = 64 * 1024 * 1024;

export const COMPLETENESS = [
  "idle",
  "open",
  "complete",
  "incomplete",
  "over_budget",
] as const satisfies readonly TabularCompleteness[];
export type Completeness = (typeof COMPLETENESS)[number];

/** How a result ended, as its producer tells the sink. */
export type SinkCloseReason = Extract<Completeness, "complete" | "incomplete">;

export const PUSH_RESULTS = ["ok", "over_budget"] as const;
export type PushResult = (typeof PUSH_RESULTS)[number];

export interface BufferSnapshot {
  readonly revision: number;
  readonly rowCount: number;
  readonly completeness: Completeness;
}

/** Receives decoded batches for one result at a time. */
export interface BatchSink {
  /** Starts a new result, releasing whatever the previous one retained. */
  open(schema: Schema): void;
  push(batch: RecordBatch): PushResult;
  close(reason: SinkCloseReason): void;
  /**
   * Discards the current result, so rows of a previous query never sit under a new one. It may come before any
   * `open` (a controller resets its sink before its first run), and it never throws.
   */
  reset(): void;
}

export interface ResultBufferOptions {
  readonly budgetBytes?: number;
  readonly formatter?: CellFormatter;
}

/**
 * Holds the batches of one result within a byte budget, and formats the cells a view asks for.
 * `subscribe` and `getSnapshot` are bound, so they can be handed to `useSyncExternalStore` as they are.
 */
export class ResultBuffer implements BatchSink, TabularSource {
  private readonly budgetBytes: number;
  private readonly formatter: CellFormatter;
  private readonly listeners = new Set<() => void>();
  private readonly counted = new Set<ArrayBufferLike>();
  private batches: RecordBatch[] = [];
  /** Column vectors per batch, built on first read: `getChildAt` allocates a new `Vector` on every call. */
  private columnVectors: (Vector | undefined)[][] = [];
  private offsets: number[] = [];
  private currentSchema: Schema | null = null;
  /** The schema `describedColumns` describes: null once a new result opens, which gets its own. */
  private describedSchema: Schema | null = null;
  private describedColumns: readonly DataColumn[] = [];
  private rowCount = 0;
  private retained = 0;
  private isDisposed = false;
  private snapshot: BufferSnapshot = { revision: 0, rowCount: 0, completeness: "idle" };

  /** @throws RangeError when `budgetBytes` is not a non-negative safe integer. */
  constructor(options: ResultBufferOptions = {}) {
    const budgetBytes = options.budgetBytes ?? DEFAULT_BUDGET_BYTES;
    if (!Number.isSafeInteger(budgetBytes) || budgetBytes < 0) {
      throw new RangeError("budgetBytes must be a non-negative safe integer");
    }
    this.budgetBytes = budgetBytes;
    this.formatter = options.formatter ?? new CellFormatter();
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  get schema(): Schema | null {
    return this.currentSchema;
  }

  get columns(): readonly DataColumn[] {
    if (this.describedSchema !== this.currentSchema) {
      this.describedSchema = this.currentSchema;
      this.describedColumns = (this.currentSchema?.fields ?? []).map(({ name, type, nullable }) => ({
        name,
        type: String(type),
        isNullable: nullable,
      }));
    }
    return this.describedColumns;
  }

  get retainedBytes(): number {
    return this.retained;
  }

  open(schema: Schema): void {
    if (this.isDisposed) return;
    this.release();
    this.currentSchema = schema;
    this.describedSchema = null;
    this.publish("open");
  }

  push(batch: RecordBatch): PushResult {
    if (this.isDisposed || this.snapshot.completeness !== "open") {
      return this.snapshot.completeness === "over_budget" ? "over_budget" : "ok";
    }
    const incoming = new Set<ArrayBufferLike>();
    this.collectBuffers(batch.data, incoming);
    let added = 0;
    for (const buffer of incoming) if (!this.counted.has(buffer)) added += buffer.byteLength;
    if (this.retained + added > this.budgetBytes) {
      this.publish("over_budget");
      return "over_budget";
    }
    for (const buffer of incoming) this.counted.add(buffer);
    this.retained += added;
    this.offsets.push(this.rowCount);
    this.batches.push(batch);
    this.rowCount += batch.numRows;
    this.publish("open");
    return "ok";
  }

  close(reason: SinkCloseReason): void {
    if (this.isDisposed || this.snapshot.completeness !== "open") return;
    this.publish(reason);
  }

  reset(): void {
    if (this.isDisposed || this.snapshot.completeness === "idle") return;
    this.release();
    this.publish("idle");
  }

  subscribe(listener: () => void): () => void {
    if (this.isDisposed) return () => undefined;
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Same reference until something observable changes, as `useSyncExternalStore` requires. */
  getSnapshot(): BufferSnapshot {
    return this.snapshot;
  }

  /** @throws RangeError when the row or the column is out of range. */
  cell(row: number, column: number): CellValue {
    const { vector, index } = this.locate(row, column);
    return this.formatter.format(vector, index);
  }

  /** @throws RangeError when the row or the column is out of range. */
  numberAt(row: number, column: number): number | null {
    const { vector, index } = this.locate(row, column);
    return this.formatter.position(vector, index);
  }

  /** Final: releases everything and turns every later call into a no-op. */
  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.listeners.clear();
    this.release();
    this.publish("idle");
  }

  /** The batch's vector that holds a cell, and the cell's index in it. */
  private locate(row: number, column: number): { readonly vector: Vector; readonly index: number } {
    if (!Number.isInteger(row) || row < 0 || row >= this.rowCount) throw new RangeError(`row ${row} is out of range`);
    const batchIndex = this.batchIndexOf(row);
    const vector = this.columnVector(batchIndex, column);
    if (!vector) throw new RangeError(`column ${column} is out of range`);
    return { vector, index: row - (this.offsets[batchIndex] ?? 0) };
  }

  private columnVector(batchIndex: number, column: number): Vector | undefined {
    const vectors = (this.columnVectors[batchIndex] ??= []);
    vectors[column] ??= this.batches[batchIndex]?.getChildAt(column) ?? undefined;
    return vectors[column];
  }

  private release(): void {
    this.batches = [];
    this.columnVectors = [];
    this.offsets = [];
    this.currentSchema = null;
    this.counted.clear();
    this.rowCount = 0;
    this.retained = 0;
  }

  private publish(completeness: Completeness): void {
    this.snapshot = { revision: this.snapshot.revision + 1, rowCount: this.rowCount, completeness };
    const listenersNow = [...this.listeners];
    for (const listener of listenersNow) listener();
  }

  private batchIndexOf(row: number): number {
    let low = 0;
    let high = this.offsets.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >>> 1;
      if ((this.offsets[middle] ?? 0) <= row) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  private collectBuffers(data: Data, into: Set<ArrayBufferLike>): void {
    for (const view of [data.values, data.nullBitmap, data.valueOffsets, data.typeIds]) {
      if (view && ArrayBuffer.isView(view) && view.buffer.byteLength > 0) into.add(view.buffer);
    }
    for (const child of data.children) this.collectBuffers(child, into);
    for (const chunk of data.dictionary?.data ?? []) this.collectBuffers(chunk, into);
  }
}
