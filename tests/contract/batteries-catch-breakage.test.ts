import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const VITEST = join(ROOT, "node_modules", "vitest", "vitest.mjs");
const BREAKAGE_CONFIG = join(import.meta.dirname, "breakage", "vitest.config.ts");
/** A hung case fails when the battery's per-case timeout (2 s) runs out; a little slack for the timer. */
const HUNG_CASE_MIN_MS = 1_900;

interface CaseResult {
  readonly ancestorTitles: readonly string[];
  readonly title: string;
  readonly status: string;
  readonly duration?: number;
}

/** One Vitest run over every broken variant in `breakage/`, in a process of its own, read from its JSON report. */
class BatteryRun {
  private constructor(private readonly cases: readonly CaseResult[]) {}

  static execute(): BatteryRun {
    const folder = mkdtempSync(join(tmpdir(), "loom-front-breakage-"));
    const report = join(folder, "report.json");
    // The worker's own VITEST_* variables would make the child believe it runs inside this run.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("VITEST")));
    try {
      spawnSync(process.execPath, [VITEST, "run", "--config", BREAKAGE_CONFIG, "--reporter=json", `--outputFile=${report}`], {
        cwd: ROOT,
        env,
        encoding: "utf8",
      });
      const parsed = JSON.parse(readFileSync(report, "utf8")) as { testResults: { assertionResults: CaseResult[] }[] };
      return new BatteryRun(parsed.testResults.flatMap((file) => file.assertionResults));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  /** The cases that failed for `variant`, by title. */
  failuresOf(variant: string): string[] {
    return this.casesOf(variant)
      .filter((result) => result.status === "failed")
      .map((result) => result.title);
  }

  /** How many cases ran for `variant`, so a fixture that never loaded cannot pass for one that broke nothing. */
  countOf(variant: string): number {
    return this.casesOf(variant).length;
  }

  durationOf(variant: string, title: string): number {
    return this.casesOf(variant).find((result) => result.title === title)?.duration ?? 0;
  }

  private casesOf(variant: string): CaseResult[] {
    return this.cases.filter((result) => result.ancestorTitles[0]?.startsWith(`${variant} honours `));
  }
}

const TOKEN = {
  holds: "resolves the token it holds",
  isNull: "resolves null when there is no token, never an empty string",
  isStable: "resolves the same token on every call while it holds it",
} as const;
const CSRF = {
  holds: "answers the token the BFF set, synchronously",
  isNull: "answers null when there is no token, never an empty string",
  isStable: "answers the same token on every call",
} as const;
const PREFERENCE = {
  isNull: "loads null for a key never saved",
  loads: "loads what it saved, and the last value saved",
  keepsApart: "keeps keys apart",
} as const;
const SINK = {
  pushBeforeOpen: "never throws on a push before open",
  withinBudget: "answers ok to a push within its budget",
  overBudget: "answers over_budget once a push exceeds its budget, and to every push after it",
  closeAndReset: "never throws on close or reset, whatever came before",
  afterReset: "accepts batches again after a reset and a new open",
} as const;
const TRANSPORT = {
  schema: "resolves start with the result's schema",
  batches: "delivers every batch in order, then ends",
  earlyAbort: "rejects start with an AbortError when the signal has already aborted",
  streamAbort: "rejects the batches when the signal aborts during the stream",
  brokenStream: "rejects the batches when the stream breaks",
  status: "answers the server's status of the query it started",
  cancel: "settles cancel, even if by rejecting",
} as const;

/** Each broken variant, the battery's case count, and the one case its breakage must fail. */
const BREAKAGES = [
  ["WrongTokenSource", 3, TOKEN.holds],
  ["EmptyStringTokenSource", 3, TOKEN.isNull],
  ["ForgetfulTokenSource", 3, TOKEN.isStable],
  ["WrongCsrfTokenSource", 3, CSRF.holds],
  ["EmptyStringCsrfTokenSource", 3, CSRF.isNull],
  ["ForgetfulCsrfTokenSource", 3, CSRF.isStable],
  ["EmptyStringPreferenceStore", 3, PREFERENCE.isNull],
  ["FirstValuePreferenceStore", 3, PREFERENCE.loads],
  ["SingleSlotPreferenceStore", 3, PREFERENCE.keepsApart],
  ["ThrowsBeforeOpenSink", 5, SINK.pushBeforeOpen],
  ["RefusesFirstPushSink", 5, SINK.withinBudget],
  ["IgnoresBudgetSink", 5, SINK.overBudget],
  ["ThrowsOnStrayCloseSink", 5, SINK.closeAndReset],
  ["RetiresOnResetSink", 5, SINK.afterReset],
  ["WrongSchemaTransport", 7, TRANSPORT.schema],
  ["ReversedBatchesTransport", 7, TRANSPORT.batches],
  ["EndlessStreamTransport", 7, TRANSPORT.batches],
  ["IgnoresEarlyAbortTransport", 7, TRANSPORT.earlyAbort],
  ["IgnoresStreamAbortTransport", 7, TRANSPORT.streamAbort],
  ["UnbrokenStreamTransport", 7, TRANSPORT.brokenStream],
  ["WrongStatusTransport", 7, TRANSPORT.status],
  ["HangingCancelTransport", 7, TRANSPORT.cancel],
] as const;

describe("every contract battery catches what breaks its rules (SC-003)", () => {
  let run: BatteryRun;

  beforeAll(() => {
    run = BatteryRun.execute();
  }, 120_000);

  it.each(BREAKAGES)("%s fails only its rule's case", (variant, count, rule) => {
    expect(run.countOf(variant)).toBe(count);
    expect(run.failuresOf(variant)).toEqual([rule]);
  });

  it.each([
    ["EndlessStreamTransport", TRANSPORT.batches],
    ["HangingCancelTransport", TRANSPORT.cancel],
  ] as const)("%s fails by timeout instead of hanging the run (FR-008)", (variant, rule) => {
    expect(run.durationOf(variant, rule)).toBeGreaterThanOrEqual(HUNG_CASE_MIN_MS);
  });
});
