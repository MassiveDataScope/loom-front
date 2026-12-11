import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WorkflowDirectory, WorkflowFile } from "../support/workflows";

const WORKFLOWS = WorkflowDirectory.load(join(import.meta.dirname, "..", "..", ".github", "workflows"));
const CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1";

/** The repository's workflows keep the contract in specs/007-quality-ci/contracts/workflows.md. */
describe("the workflow contract", () => {
  it.each(WORKFLOWS.files.map((file) => [file.name, file] as const))(
    "%s pins every third party by commit",
    (_, file) => {
      expect(file.unpinnedUses()).toEqual([]);
    },
  );

  it.each(WORKFLOWS.files.map((file) => [file.name, file] as const))(
    "%s grants nothing at the top and states every job's permissions",
    (_, file) => {
      expect(file.hasNoRootPermissions()).toBe(true);
      expect(file.jobsWithoutPermissions()).toEqual([]);
    },
  );

  it.each(WORKFLOWS.files.map((file) => [file.name, file] as const))(
    "%s never leaves the token in a checkout",
    (_, file) => {
      expect(file.jobsPersistingCredentials()).toEqual([]);
    },
  );

  it("waits in gate for every other job of ci.yml, whatever they ended in", () => {
    const ci = WORKFLOWS.file("ci.yml");

    expect(ci.jobsMissingFromGate()).toEqual([]);
    expect(ci.gateRunsAlways()).toBe(true);
  });

  it("leaves CodeQL to GitHub's default setup", () => {
    expect(WORKFLOWS.files.filter((file) => file.runsOwnCodeql()).map((file) => file.name)).toEqual([]);
  });

  it("mints OIDC tokens only to publish and to post the Scorecard", () => {
    expect(WORKFLOWS.idTokenJobsOutside(["release.yml", "scorecard.yml"])).toEqual([]);
  });

  it("keeps the Scorecard workflow publishable", () => {
    expect(WORKFLOWS.file("scorecard.yml").scorecardProblems()).toEqual([]);
  });

  it("has the gates of spec 007", () => {
    expect(WORKFLOWS.file("ci.yml").jobNames).toEqual(expect.arrayContaining(["sonar", "zizmor"]));
    expect(
      ["pr-title.yml", "scorecard.yml", "dependabot-auto-merge.yml"].filter((name) => !WORKFLOWS.has(name)),
    ).toEqual([]);
  });
});

describe("each rule of the workflow contract fails when broken", () => {
  it("catches a tag, a short SHA and a missing version comment, and lets a local action through", () => {
    const file = WorkflowFile.fromText(
      "x.yml",
      `permissions: {}
jobs:
  a:
    permissions: {}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@8fccf15
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
      - uses: ./.github/actions/local
      - uses: ${CHECKOUT}
`,
    );

    expect(file.unpinnedUses()).toEqual([
      "- uses: actions/checkout@v7",
      "- uses: actions/setup-node@8fccf15",
      "- uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9",
    ]);
  });

  it("catches permissions granted at the top and a job without its own", () => {
    const file = WorkflowFile.fromText(
      "x.yml",
      `permissions:
  contents: read
jobs:
  a:
    steps: []
`,
    );

    expect(file.hasNoRootPermissions()).toBe(false);
    expect(file.jobsWithoutPermissions()).toEqual(["a"]);
  });

  it("catches a checkout that keeps its credentials", () => {
    const file = WorkflowFile.fromText(
      "x.yml",
      `permissions: {}
jobs:
  a:
    permissions: {}
    steps:
      - uses: ${CHECKOUT}
`,
    );

    expect(file.jobsPersistingCredentials()).toEqual(["a"]);
  });

  it("catches a job gate forgets and a gate that skips on failure", () => {
    const file = WorkflowFile.fromText(
      "ci.yml",
      `permissions: {}
jobs:
  check: { permissions: {} }
  e2e: { permissions: {} }
  gate:
    permissions: {}
    needs: [check]
`,
    );

    expect(file.jobsMissingFromGate()).toEqual(["e2e"]);
    expect(file.gateRunsAlways()).toBe(false);
  });

  it("catches CodeQL run by the workflow, through the action or the reusable workflow", () => {
    const action = WorkflowFile.fromText(
      "x.yml",
      `permissions: {}
jobs:
  a:
    permissions: {}
    steps:
      - uses: github/codeql-action/analyze@819595899d1cfe1cc8699600736abce75d59edb3 # v4.39.6
`,
    );
    const reusable = WorkflowFile.fromText(
      "y.yml",
      `permissions: {}
jobs:
  security:
    permissions: {}
    uses: MassiveDataScope/loom-actions/.github/workflows/repo-security.yml@162f79c6b75e77b9f090df823db968cbb93fa817 # v1.13.3
    with:
      codeql-languages: "javascript-typescript"
`,
    );

    expect([action.runsOwnCodeql(), reusable.runsOwnCodeql()]).toEqual([true, true]);
  });

  it("catches an OIDC token outside the publishing workflows", () => {
    const file = WorkflowFile.fromText(
      "x.yml",
      `permissions: {}
jobs:
  a:
    permissions:
      id-token: write
`,
    );

    expect(file.jobsWithIdToken()).toEqual(["a"]);
  });

  it("catches a Scorecard workflow Scorecard would refuse to publish", () => {
    const file = WorkflowFile.fromText(
      "scorecard.yml",
      `permissions: {}
env:
  A: b
jobs:
  analysis:
    permissions: {}
    steps:
      - run: echo
  other:
    permissions: {}
`,
    );

    expect(file.scorecardProblems()).toEqual([
      "2 jobs",
      "workflow env or defaults",
      "analysis: no id-token: write",
      "analysis: a run step",
      "other: no id-token: write",
    ]);
  });
});

describe("the stricter rules of the workflow contract fail when broken", () => {
  it("catches text after the commit and a version comment that is not a version", () => {
    const file = WorkflowFile.fromText(
      "x.yml",
      `permissions: {}
jobs:
  a:
    permissions: {}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1-evil # v7.0.1
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7 latest
`,
    );

    expect(file.unpinnedUses()).toHaveLength(2);
  });

  it("treats permissions written as a string, or left empty, as not stated", () => {
    const file = WorkflowFile.fromText(
      "x.yml",
      `permissions: {}
jobs:
  all:
    permissions: write-all
  empty:
    permissions:
`,
    );

    expect(file.jobsWithoutPermissions()).toEqual(["all", "empty"]);
    expect(file.jobsWithIdToken()).toEqual(["all"]);
  });

  it("catches a Scorecard job with an action, a container or a missing token Scorecard does not allow", () => {
    const file = WorkflowFile.fromText(
      "scorecard.yml",
      `permissions: {}
jobs:
  analysis:
    permissions:
      contents: read
    container: node:24
    steps:
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
`,
    );

    expect(file.scorecardProblems()).toEqual([
      "analysis: a container or services",
      "analysis: no id-token: write",
      "analysis: uses actions/setup-node",
    ]);
  });
});
