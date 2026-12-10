# Contributing to loom-front

Thank you for your interest in improving loom-front. This guide explains how to set up the project, which checks a
change must pass and which rules the code follows.

## Setup

You need Node.js 24 or later.

```sh
npm ci
npx playwright install chromium webkit   # once, for the end-to-end tests
```

## Checks

Every pull request must pass the same checks as CI:

```sh
npm run format:check && npm run lint && npm run typecheck && npm test   # unit, contract and architecture tests
npm run build && npm run test:dist              # the package exactly as it is published
npm run test:e2e                                # the playground in Playwright with axe: desktop, plus notices on two mobile viewports
```

`npm run playground` serves the playground locally.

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
- **framework**: a component (`UpperCamelCase`) or a hook (`use…`) in `react/`, `ui/` or `grid/`, or a callback a
  library requires;
- **composition**: it assembles several objects and belongs to none of them.

A new module-level function is registered in `ALLOWED_LOOSE_FUNCTIONS` (`tests/architecture/loose-functions.ts`)
with its file, its reason and one line that justifies it.

## Commits and releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(ui): …`,
`fix(arrow): …`). [release-please](https://github.com/googleapis/release-please) reads them to choose the next
version and write the changelog. Each push to `master` runs release-please, and releasable commits create or update
a release pull request. Merging it tags the version and stages it on npm with trusted publishing, and a maintainer
approves it with 2FA before it goes live.

## Reporting a vulnerability

Do not open a public issue: follow [SECURITY.md](SECURITY.md).
