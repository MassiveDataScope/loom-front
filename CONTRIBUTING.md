# Contributing to loom-front

Thank you for your interest in improving loom-front. This guide explains how to set up the project, which checks a
change must pass and which rules the code follows.

## Setup

You need Node.js 24 or later.

```sh
npm ci
npx playwright install chromium firefox webkit   # once, for the end-to-end tests
```

## Checks

Every pull request must pass the same checks as CI:

```sh
npm run format:check && npm run lint && npm run typecheck && npm test   # unit, contract and architecture tests
npm run build && npm run test:dist              # the package exactly as it is published, publint and attw included
npm run test:e2e                                # the playground in Playwright with axe: three desktop engines, two phones
```

`npm run playground` serves the playground locally.

### Browser engines

The end-to-end tests run on every pull request in one job per engine, all of them required:

| Job              | Projects of `playwright.config.ts` | What they run                                                  |
| ---------------- | ---------------------------------- | -------------------------------------------------------------- |
| `e2e (chromium)` | `chromium`, `mobile-chromium`      | every spec on a desktop; the specs of `PHONE_SPECS` on a phone |
| `e2e (firefox)`  | `firefox`                          | every spec on a desktop                                        |
| `e2e (webkit)`   | `webkit`, `mobile-webkit`          | every spec on a desktop; the specs of `PHONE_SPECS` on a phone |

Run one with `npm run test:e2e -- --project=firefox`. The tests tagged `@timed` measure milliseconds, so CI runs them after
the rest and one at a time: `npm run test:e2e -- --grep @timed --workers=1`. WebKit is not Safari: a real Safari and a real iPhone are not
tested.

A spec is skipped on an engine only when the engine, or the way Playwright drives it, lacks what the test needs, and the
reason is written in the `test.skip`:

| Skipped on      | Test                                                       | Why                                                                                 |
| --------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Firefox, WebKit | `charts.limits`: stays responsive with 5,000 points        | only Chromium reports long tasks                                                    |
| Firefox, WebKit | `charts.span`: leaves a finger to move the page            | only Chromium lets a test drag a finger, through its DevTools protocol              |
| WebKit          | `forms` and `session-pieces`: forced colours               | WebKit has no forced colours mode                                                   |
| Firefox, WebKit | `forms`: files really dropped on a file field              | only Chromium lets a test drop a file, through its DevTools protocol                |
| WebKit          | `dialog`: a search field is emptied by Escape              | Playwright's WebKit sends an Escape that a search field does not take               |
| Firefox         | `listing`: axe in forced colours                           | Playwright's Firefox paints the system's highlight below 4.5:1 under a selected row |
| mobile-webkit   | `notices.mobile`: a tapped close button moves the focus on | Safari does not focus a tapped button, so there is no focus to move                 |

Skips by device (a phone has no keyboard, no mouse; a desktop has no coarse pointer) are in each spec.

WebKit also differs in four ways that the tests allow for: every control is reached with Option+Tab
(`tests/support/keyboard.ts`), a clicked button takes no focus, a `Secure` cookie needs HTTPS even from this machine,
so `session.spec.ts` serves its page with a self-signed certificate made by `openssl`, and the scroll is not anchored,
so a spec opens the playground with `Playground.open`, which waits for what arrives late.

### What CI adds

| Gate                            | Fails when                                                                                      | Reproduce locally                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `pr-title`                      | the title is not a Conventional Commit with a known scope, or has `!` without the `major` label | `printf 'feat(ui): x\n' \| npx --no -- commitlint`          |
| `commits`                       | a commit message of the pull request breaks the same rules                                      | `npx --no -- commitlint --from origin/master`               |
| `check (24)`, `check (current)` | lint, types, tests or `dist` fail on the oldest supported Node or on the latest one             | `npm test` on each version                                  |
| coverage                        | statements, branches, functions or lines drop below the thresholds in `vitest.config.ts`        | `npm run test:coverage`                                     |
| package                         | publint (strict) or Are the Types Wrong find a problem in the packed tarball                    | `npm run build && npm run check:package`                    |
| `sonar`                         | the SonarCloud quality gate fails on the new code                                               | the pull request's SonarCloud comment                       |
| `zizmor`                        | a workflow has a medium or higher finding                                                       | `uvx zizmor@1.33.1 --min-severity medium .github/workflows` |

Codecov reports coverage on each pull request but never fails it. [OpenSSF Scorecard](https://scorecard.dev) runs
weekly and on every push to `master`.

### Deliberate exceptions

- **Are the Types Wrong** excludes `styles.css` and `tokens.css`: style sheets have no types by design. It uses the
  `esm-only` profile because the package does not support `require`.
- **commitlint** turns `subject-case` off: Dependabot writes `Bump …` with a capital and its messages cannot be
  changed.
- **SonarCloud** ignores `typescript:S2187` in contract and documentation tests, whose cases the imported batteries
  register, and `typescript:S1607` in the end-to-end tests, which skip a test on purpose by device.
- **Workflows** install with `npm ci --ignore-scripts`, so no dependency runs code at install time; hooks are only
  for contributors. The release jobs keep no `setup-node` cache, because a poisoned cache would run where the
  publish credential is minted.
- **CodeQL** runs through GitHub's default setup; a second, workflow-run analysis would be rejected.
- **Dependabot** pull requests merge themselves on patch and minor updates once every check passes, except
  `openapi-fetch`, which is pinned and reviewed by hand as a security change.

### Rules that read the types

`no-floating-promises`, `no-misused-promises`, `await-thenable` and `switch-exhaustiveness-check` need the types of the
whole program, so a file they lint has to be in `tsconfig.json`. A promise that is left on its own on purpose is
written with `void`, after making sure that it cannot reject unheard: `void` hides the finding, not the failure.

### Function limits

A function in `src/` or `playground/` has a complexity of 10 and 50 lines at most, blank lines and comments aside. When
one goes over, split it by what it does. `eslint-suppressions.json` counts, by file, the older ones that already did:

- A file may not go over its count.
- The batteries in `src/testing/vitest/` have no limit of lines: each is one function around all its tests.
- When you mend one, the lint fails until you run `npx eslint . --prune-suppressions` and commit the file.
- Do not add to the list to get a change through.

CI does not notice an older function that grows. The maintainers' end-of-turn gate does, and Oxlint is installed only
for it.

### Git hooks

`npm ci` installs the hooks with [husky](https://typicode.github.io/husky/):

| Hook         | Runs                                                                                                                                           | Why                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `pre-commit` | ESLint with `--fix` and [Prettier](https://prettier.io/), on the staged files only ([lint-staged](https://github.com/lint-staged/lint-staged)) | catches lint and format errors in seconds |
| `commit-msg` | [commitlint](https://commitlint.js.org/) with the Conventional Commits rules                                                                   | release-please reads every message        |
| `pre-push`   | `npm run typecheck && npm test`                                                                                                                | what CI runs first, before it reaches CI  |

CI checks the commit messages of every pull request again, so `--no-verify` only delays the failure.

## Code rules

- **Tests first**, with expected values written by hand.
- **No new production dependencies.** Peers stay optional, one set per entry point.
- **No product vocabulary.** The library never imports a product, and its texts arrive as injected labels: it ships
  no i18n library.
- **Strict CSP.** No `eval`, `new Function` or HTML sinks; the linter enforces this.
- **Layer boundaries.** `LAYERS` in `eslint.config.js` declares what each layer may import.
- **Vocabularies** are `as const` objects.

### Every piece of logic has one owner

Logic lives in the object that holds the data. A module-level function is accepted only for one of these reasons,
and an architecture test (`tests/architecture/loose-functions.test.ts`) enforces it:

- **pure**: it works on primitive or third-party data;
- **framework**: a component (`UpperCamelCase`) or a hook (`use…`) in `react/`, `ui/`, `grid/`, `charts/` or `query/`, or a callback a
  library requires;
- **composition**: it assembles several objects and belongs to none of them.

A new module-level function is registered in `ALLOWED_LOOSE_FUNCTIONS` (`tests/architecture/loose-functions.ts`)
with its file, its reason and one line that justifies it.

`tests/architecture/owner-rules.test.ts` adds two rules for `src/`:

- A function registered as **pure** takes no type of the project, neither imported from a relative path nor a class,
  interface or object alias of its own file. One that does belongs to that type, or to a collaborator of it.
- A class with one public static method, no instance member and no constructor that gives it state is registered in
  `ALLOWED_ONE_STATIC_CLASSES` with its motive; an entry with no such class fails.

## Commits and releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(ui): …`,
`fix(arrow): …`). [release-please](https://github.com/googleapis/release-please) reads them to choose the next
version and write the changelog. Each push to `master` runs release-please, and releasable commits create or update
a release pull request. Merging it tags the version and stages it on npm with trusted publishing, and a maintainer
approves it with 2FA before it goes live. Each GitHub release also carries the tarball and its signed provenance
(`<tarball>.sigstore.json`): `gh attestation verify <tarball> --repo MassiveDataScope/loom-front --bundle <tarball>.sigstore.json`
checks it.

## Reporting a vulnerability

Do not open a public issue: follow [SECURITY.md](SECURITY.md).
