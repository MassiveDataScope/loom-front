import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

interface Step {
  readonly uses?: string;
  readonly run?: string;
  readonly with?: Readonly<Record<string, unknown>>;
}

interface Job {
  readonly permissions?: string | Readonly<Record<string, string>> | null;
  readonly needs?: string | readonly string[];
  readonly if?: string;
  readonly uses?: string;
  readonly with?: Readonly<Record<string, unknown>>;
  readonly env?: unknown;
  readonly defaults?: unknown;
  readonly container?: unknown;
  readonly services?: unknown;
  readonly steps?: readonly Step[];
}

interface WorkflowDocument {
  readonly permissions?: unknown;
  readonly env?: unknown;
  readonly defaults?: unknown;
  readonly jobs: Readonly<Record<string, Job>>;
}

/** A third-party action or reusable workflow pinned to a full commit, with its version in a trailing comment. */
const PINNED_USES = /^\s*(?:-\s+)?uses:\s+[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+#\s+v\d+(?:\.\d+){0,2}\s*$/;
const ANY_USES = /^\s*(?:-\s+)?uses:\s+(\S+)/;
const CODEQL_ANALYZE = "github/codeql-action/analyze";

/** The only actions a Scorecard job may use when it publishes its results. */
const SCORECARD_ACTIONS = [
  "actions/checkout@",
  "actions/upload-artifact@",
  "github/codeql-action/upload-sarif@",
  "ossf/scorecard-action@",
  "step-security/harden-runner@",
] as const;

/** One GitHub Actions workflow, read both as YAML and as text: the version comments only survive in the text. */
export class WorkflowFile {
  private constructor(
    readonly name: string,
    private readonly lines: readonly string[],
    private readonly document: WorkflowDocument,
  ) {}

  static fromText(name: string, text: string): WorkflowFile {
    return new WorkflowFile(name, text.split("\n"), parse(text) as WorkflowDocument);
  }

  get jobNames(): readonly string[] {
    return Object.keys(this.document.jobs);
  }

  /** Every `uses:` line that names a third party without a full commit SHA and a version comment. */
  unpinnedUses(): readonly string[] {
    return this.lines
      .filter((line) => ANY_USES.test(line) && !ANY_USES.exec(line)?.[1]?.startsWith("./"))
      .filter((line) => !PINNED_USES.test(line))
      .map((line) => line.trim());
  }

  hasNoRootPermissions(): boolean {
    const permissions = this.document.permissions;
    return typeof permissions === "object" && permissions !== null && Object.keys(permissions).length === 0;
  }

  /** Jobs that state no permissions of their own, or state them as a shorthand such as `write-all`. */
  jobsWithoutPermissions(): readonly string[] {
    return this.jobNames.filter((name) => !this.statesPermissions(name));
  }

  jobsWithIdToken(): readonly string[] {
    return this.jobNames.filter((name) => {
      const permissions = this.job(name).permissions;
      if (permissions === "write-all") return true;
      return this.statesPermissions(name) && (permissions as Record<string, string>)["id-token"] === "write";
    });
  }

  /** Jobs whose `actions/checkout` keeps the token in the git config for later steps. */
  jobsPersistingCredentials(): readonly string[] {
    return this.jobNames.filter((name) =>
      this.steps(name).some(
        (step) => step.uses?.startsWith("actions/checkout@") && step.with?.["persist-credentials"] !== false,
      ),
    );
  }

  runsOwnCodeql(): boolean {
    return this.jobNames.some((name) => {
      const job = this.job(name);
      const languages = job.with?.["codeql-languages"];
      const passesLanguages = typeof languages === "string" && languages.trim() !== "";
      return passesLanguages || this.steps(name).some((step) => step.uses?.startsWith(CODEQL_ANALYZE));
    });
  }

  /** The jobs `gate` should wait for and does not, or every job when there is no `gate`. */
  jobsMissingFromGate(): readonly string[] {
    const gate = this.document.jobs["gate"];
    const needs = gate === undefined ? [] : [gate.needs ?? []].flat();
    return this.jobNames.filter((name) => name !== "gate" && !needs.includes(name));
  }

  gateRunsAlways(): boolean {
    return this.document.jobs["gate"]?.if?.includes("always()") === true;
  }

  /** What breaks Scorecard's rules for publishing results: one job, no `run`, no `env` or `defaults`. */
  scorecardProblems(): readonly string[] {
    const problems: string[] = [];
    if (this.jobNames.length !== 1) problems.push(`${this.jobNames.length} jobs`);
    if (this.document.env !== undefined || this.document.defaults !== undefined)
      problems.push("workflow env or defaults");
    for (const name of this.jobNames) {
      const job = this.job(name);
      if (job.env !== undefined || job.defaults !== undefined) problems.push(`${name}: env or defaults`);
      if (job.container !== undefined || job.services !== undefined) problems.push(`${name}: a container or services`);
      if (!this.jobsWithIdToken().includes(name)) problems.push(`${name}: no id-token: write`);
      if (this.steps(name).some((step) => step.run !== undefined)) problems.push(`${name}: a run step`);
      for (const step of this.steps(name)) {
        const uses = step.uses;
        if (uses !== undefined && !SCORECARD_ACTIONS.some((allowed) => uses.startsWith(allowed))) {
          problems.push(`${name}: uses ${uses.split("@")[0] ?? uses}`);
        }
      }
    }
    return problems;
  }

  private statesPermissions(name: string): boolean {
    const permissions = this.job(name).permissions;
    return typeof permissions === "object" && permissions !== null;
  }

  private job(name: string): Job {
    return this.document.jobs[name] as Job;
  }

  private steps(name: string): readonly Step[] {
    return this.job(name).steps ?? [];
  }
}

/** The repository's `.github/workflows`, the files the workflow contract reads. */
export class WorkflowDirectory {
  private constructor(readonly files: readonly WorkflowFile[]) {}

  static load(directory: string): WorkflowDirectory {
    const names = readdirSync(directory).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"));
    return new WorkflowDirectory(
      names.map((name) => WorkflowFile.fromText(name, readFileSync(join(directory, name), "utf8"))),
    );
  }

  has(name: string): boolean {
    return this.files.some((file) => file.name === name);
  }

  file(name: string): WorkflowFile {
    const file = this.files.find((candidate) => candidate.name === name);
    if (file === undefined) throw new Error(`no workflow ${name}`);
    return file;
  }

  /** `file:job` for every job that may mint an OIDC token, outside the workflows allowed to. */
  idTokenJobsOutside(allowed: readonly string[]): readonly string[] {
    return this.files
      .filter((file) => !allowed.includes(file.name))
      .flatMap((file) => file.jobsWithIdToken().map((job) => `${file.name}:${job}`));
  }
}
