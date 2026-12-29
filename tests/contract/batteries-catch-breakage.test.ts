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
      spawnSync(
        process.execPath,
        [VITEST, "run", "--config", BREAKAGE_CONFIG, "--reporter=json", `--outputFile=${report}`],
        {
          cwd: ROOT,
          env,
          encoding: "utf8",
        },
      );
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
  withinBudget: "answers ok to a push within its budget",
  overBudget: "answers over_budget once a push exceeds its budget, and to every push after it",
  countsEveryPush: "counts every push of a result against its budget, not each batch alone",
  releasesOnOpen: "releases what it retained when a new result opens",
  resetBeforeOpen: "never throws on a reset, even before any open",
  closeBeforeOpen: "never throws on a close, even before any open",
  afterReset: "accepts batches again after a reset and a new open",
} as const;
const SOURCE = {
  idle: "has no columns and no rows before its first result",
  columns: "names its columns in order and says which may be null",
  exact: "reads the exact text and the kind of every value",
  position: "gives a position to numbers, dates and instants, and to nothing else",
  nulls: "reads a null as a null, never as a zero or an empty text",
  partial: "keeps the rows that arrived when the result is cut short",
  reopens: "discards the previous rows when a new result opens",
  ownColumns: "gives each result its own columns, so that a view can tell one result from the next",
  isStable: "answers the same snapshot and the same columns until something changes",
  listeners: "tells its listeners of every change until they leave, with its methods detached from it",
  range: "refuses a row or a column out of range",
} as const;
const NOTIFIER = {
  permission: "says the permission it has",
  answer: "answers what the person decides, and then says so",
  asksOnce: "never asks again once denied",
  granted: "shows nothing until granted",
  hidden: "shows nothing while the page is visible",
  whole: "shows the text and tag when granted and hidden",
  perTag: "keeps one notice per tag, the last one",
  untagged: "keeps every notice that has no tag",
  unavailable: "does nothing and never throws when unavailable",
} as const;
const GATEWAY = {
  loads: "loads who is signed in",
  nobody: "loads null when nobody is",
  renews: "renews while the session goes on",
  renewEnded: "answers ended to a renewal once the server ended the session",
  anyAccount: "takes any account as renewed while nobody was open yet",
  replaced: "answers replaced once another account has signed in, and then loads that one",
  loadEnded: "loads null once the server ended the session",
  renewUnknown: "rejects a renewal it cannot check, rather than answering ended",
  loadUnknown: "rejects a load it cannot check, rather than answering null",
  signedOut: "has nobody signed in after signing out",
  unconfirmed: "rejects a sign-out the server cannot confirm, and lets it be tried again",
  others: "signs out nobody else when another account has signed in since",
  again: "signs out the same person, who has signed in again since",
  notices: "notices a credential that another account has replaced, if the browser holds it",
  aborted: "rejects a load and a renewal whose signal has already aborted",
} as const;
const TABS = {
  tells: "tells every other tab, in order",
  notSender: "does not tell the tab that announced",
  left: "stops telling a listener that left",
  throwing: "tells the other listeners when one throws",
  value: "gives what the task in its turn gives",
  oneTurn: "never runs two turns at once, in any tab",
  released: "gives the turn back when the task fails, and passes its failure on",
} as const;
const CLOCK = {
  answers: "answers the seconds left, by use and at most",
  reads: "extends nothing when it only reads",
  extends: "starts the idle time over on extending, and leaves the maximum where it was",
  ended: "answers null to both once the session has ended",
  unknown: "rejects what it cannot know, rather than answering null",
  aborted: "rejects a call whose signal has already aborted, sending nothing",
} as const;
const ACTIVITY = {
  says: "says each time that there was activity, and nothing about it",
  returns: "says that the person came back, which is not activity, and leaving is neither",
  visible: "says whether the page can be seen",
  left: "stops calling a listener that left",
  throwing: "tells the other listeners when one throws",
} as const;
const EVENT_STREAM = {
  streams: "answers an event stream whose body carries what the server sends, before the response ends",
  headers: "sends the Accept and Last-Event-ID headers it is given",
  noId: "sends no Last-Event-ID when it is given none",
  refusal: "answers a refusal with its status, as a Response or as an ApiError",
  offline: "rejects when the server cannot be reached",
  abort: "ends the read in flight when the signal aborts",
} as const;
const TRANSPORT = {
  schema: "resolves start with the result's schema",
  batches: "delivers every batch in order, then ends",
  earlyAbort: "rejects start with an AbortError when the signal has already aborted",
  streamAbort: "rejects the batches when the signal aborts during the stream",
  brokenStream: "rejects the batches when the stream breaks",
  request: "sends the SQL and the row limit it is given: another query or another limit is refused",
  status: "answers, once the stream has ended, the server's status of the query it started, and of no other",
  statusAbort: "rejects status when its signal has already aborted",
  cancel: "cancels the query it started, and rejects when the server refuses another id",
} as const;

/** Each broken variant, its battery's case count, and the cases its breakage must fail, and only those. */
const BREAKAGES: readonly (readonly [string, number, readonly string[]])[] = [
  ["WrongTokenSource", 3, [TOKEN.holds]],
  ["EmptyStringTokenSource", 3, [TOKEN.isNull]],
  ["ForgetfulTokenSource", 3, [TOKEN.isStable]],
  ["WrongCsrfTokenSource", 3, [CSRF.holds]],
  ["EmptyStringCsrfTokenSource", 3, [CSRF.isNull]],
  ["ForgetfulCsrfTokenSource", 3, [CSRF.isStable]],
  ["EmptyStringPreferenceStore", 3, [PREFERENCE.isNull]],
  ["FirstValuePreferenceStore", 3, [PREFERENCE.loads]],
  ["SingleSlotPreferenceStore", 3, [PREFERENCE.keepsApart]],
  ["RefusesFirstPushSink", 7, [SINK.withinBudget]],
  ["IgnoresBudgetSink", 7, [SINK.overBudget, SINK.countsEveryPush]],
  ["PerBatchBudgetSink", 7, [SINK.countsEveryPush]],
  ["KeepsRetainedOnOpenSink", 7, [SINK.releasesOnOpen]],
  ["ThrowsOnResetBeforeOpenSink", 7, [SINK.resetBeforeOpen]],
  ["ThrowsOnCloseBeforeOpenSink", 7, [SINK.closeBeforeOpen]],
  ["RetiresOnResetSink", 7, [SINK.afterReset]],
  ["EagerColumnsSource", 11, [SOURCE.idle, SOURCE.ownColumns]],
  ["AllNullableSource", 11, [SOURCE.columns]],
  ["RoundingSource", 11, [SOURCE.exact]],
  ["NullIsZeroSource", 11, [SOURCE.nulls]],
  ["NotANumberSource", 11, [SOURCE.position]],
  ["ForgetsPartialSource", 11, [SOURCE.partial]],
  ["KeepsRowsOnOpenSource", 11, [SOURCE.reopens, SOURCE.ownColumns]],
  ["SharedColumnsSource", 11, [SOURCE.ownColumns]],
  ["NewSnapshotSource", 11, [SOURCE.isStable]],
  ["ClingySource", 11, [SOURCE.listeners]],
  ["LenientRangeSource", 11, [SOURCE.range]],
  ["SaysDefaultNotifier", 9, [NOTIFIER.permission]],
  ["StalePermissionNotifier", 9, [NOTIFIER.answer]],
  ["AsksAgainNotifier", 9, [NOTIFIER.asksOnce]],
  ["UngrantedShowNotifier", 9, [NOTIFIER.granted]],
  ["VisiblePageNotifier", 9, [NOTIFIER.hidden]],
  ["RenamedTagNotifier", 9, [NOTIFIER.whole]],
  ["PilingNotifier", 9, [NOTIFIER.perTag]],
  ["SharedTagNotifier", 9, [NOTIFIER.untagged]],
  ["ThrowsUnavailableNotifier", 9, [NOTIFIER.unavailable]],
  ["NoRolesGateway", 15, [GATEWAY.loads]],
  ["GuestGateway", 15, [GATEWAY.nobody]],
  ["RenewsOnceGateway", 15, [GATEWAY.renews]],
  ["IgnoresOwnerGateway", 15, [GATEWAY.replaced]],
  ["NobodyIsSomeoneGateway", 15, [GATEWAY.anyAccount]],
  ["AlwaysRenewsGateway", 15, [GATEWAY.renewEnded, GATEWAY.signedOut]],
  ["RemembersAccountGateway", 15, [GATEWAY.loadEnded]],
  ["OfflineMeansEndedGateway", 15, [GATEWAY.renewUnknown]],
  ["OfflineMeansNobodyGateway", 15, [GATEWAY.loadUnknown]],
  ["KeepsSessionOnSignOutGateway", 15, [GATEWAY.signedOut, GATEWAY.unconfirmed, GATEWAY.again]],
  ["SwallowedSignOutGateway", 15, [GATEWAY.unconfirmed]],
  ["DeafToAbortGateway", 15, [GATEWAY.aborted]],
  ["SignsOutWhoeverGateway", 15, [GATEWAY.others]],
  ["NeverNoticesGateway", 15, [GATEWAY.notices]],
  ["StuckAfterSigningInAgainGateway", 15, [GATEWAY.again]],
  ["ForgetsReasonTabs", 7, [TABS.tells]],
  ["HearsItselfTabs", 7, [TABS.notSender]],
  ["ClingyTabs", 7, [TABS.left]],
  ["FragileTabs", 7, [TABS.throwing]],
  ["LosesValueTabs", 7, [TABS.value]],
  ["NoTurnTabs", 7, [TABS.oneTurn]],
  ["KeepsTurnTabs", 7, [TABS.released]],
  ["NoMaximumClock", 6, [CLOCK.answers, CLOCK.extends]],
  ["ReadingExtendsClock", 6, [CLOCK.reads, CLOCK.aborted]],
  ["NeverExtendsClock", 6, [CLOCK.extends]],
  ["OutlivesEndClock", 6, [CLOCK.ended]],
  ["OfflineMeansOverClock", 6, [CLOCK.unknown]],
  ["DeafToAbortClock", 6, [CLOCK.aborted]],
  ["TellsMoreActivity", 5, [ACTIVITY.says]],
  ["ReturnIsActivity", 5, [ACTIVITY.returns]],
  ["AlwaysVisibleActivity", 5, [ACTIVITY.visible]],
  ["ClingyActivity", 5, [ACTIVITY.left]],
  ["FragileActivity", 5, [ACTIVITY.throwing]],
  ["BufferingStream", 6, [EVENT_STREAM.streams]],
  ["DroppedHeaderStream", 6, [EVENT_STREAM.headers]],
  ["InventedIdStream", 6, [EVENT_STREAM.noId]],
  ["LostStatusStream", 6, [EVENT_STREAM.refusal]],
  ["SwallowedOfflineStream", 6, [EVENT_STREAM.offline]],
  ["IgnoredAbortStream", 6, [EVENT_STREAM.abort]],
  ["WrongSchemaTransport", 9, [TRANSPORT.schema]],
  ["ReversedBatchesTransport", 9, [TRANSPORT.batches]],
  // A stream that never ends hangs every case that reads it to the end before asking for the status.
  ["EndlessStreamTransport", 9, [TRANSPORT.batches, TRANSPORT.status, TRANSPORT.statusAbort]],
  ["IgnoresEarlyAbortTransport", 9, [TRANSPORT.earlyAbort]],
  ["IgnoresStreamAbortTransport", 9, [TRANSPORT.streamAbort]],
  ["UnbrokenStreamTransport", 9, [TRANSPORT.brokenStream]],
  ["AnyRequestTransport", 9, [TRANSPORT.request]],
  ["WrongStatusTransport", 9, [TRANSPORT.status]],
  // A server that answers any id lets both status and cancel through.
  ["AnyQueryIdTransport", 9, [TRANSPORT.status, TRANSPORT.cancel]],
  ["IgnoresStatusAbortTransport", 9, [TRANSPORT.statusAbort]],
  ["OwnIdCancelTransport", 9, [TRANSPORT.cancel]],
  ["SwallowsCancelRefusalTransport", 9, [TRANSPORT.cancel]],
  ["HangingCancelTransport", 9, [TRANSPORT.cancel]],
];

describe("every contract battery catches what breaks its rules (SC-003)", () => {
  let run: BatteryRun;

  beforeAll(() => {
    run = BatteryRun.execute();
  }, 120_000);

  it.each(BREAKAGES)("%s fails only its rules' cases", (variant, count, rules) => {
    expect(run.countOf(variant)).toBe(count);
    expect(run.failuresOf(variant)).toEqual(rules);
  });

  it.each([
    ["EndlessStreamTransport", TRANSPORT.batches],
    ["HangingCancelTransport", TRANSPORT.cancel],
    ["BufferingStream", EVENT_STREAM.streams],
    ["IgnoredAbortStream", EVENT_STREAM.abort],
  ] as const)("%s fails by timeout instead of hanging the run (FR-008)", (variant, rule) => {
    expect(run.durationOf(variant, rule)).toBeGreaterThanOrEqual(HUNG_CASE_MIN_MS);
  });
});
