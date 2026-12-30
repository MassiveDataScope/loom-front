---
name: loom-front
description: Guidance for building screens with @massivedatascope/loom-front. Use it when you write or change code that imports the package (tables, grids, charts, forms, sessions, live data, styles), or when something in the library seems wrong.
---

# loom-front

## Where to read

Paths here start at the installed package, usually `node_modules/@massivedatascope/loom-front/`. They match the
installed version.

- Start at `docs/README.md`. It maps what you want to do to a guide. Read that guide before you write code.
- `README.md` lists every entry point and the peer dependencies it needs.
- For exact props and types, read the `.d.ts` files in `dist/types/`. Never read `dist/*.js`: it is build output.
- Some guides say `npm run playground`. That works only in the loom-front repository, not in an installed package.
  Guides also mention test and playground files that exist only there.

## Rules

- **Look before you build.** Do not copy or rewrite a component that the library already has. See `docs/README.md`.
- **Import from an entry point**, such as `@massivedatascope/loom-front/ui`. The package has no root import. See
  `README.md`.
- **Load both style sheets**, in this order: `@massivedatascope/loom-front/tokens.css`, then
  `@massivedatascope/loom-front/styles.css`. The product's own tokens come after. See `docs/styles.md`.
- **Style with the `--nt-*` tokens.** They are public. Class names are not, and may change in any version: never
  select them. See `docs/styles.md`.
- **Translate with `labels`.** A `labels` prop is partial: pass only the words you change. The defaults are English.
  See the guide of the component.
- **`DataTable` does not sort, filter or page.** It tells the host what was asked, and shows the rows the host gives.
  See `docs/tables.md`, which ends with a whole listing screen: read, filters, checked rows, confirmation, notice and
  focus.
- **The server decides permissions.** `Can` hides an action. It does not protect it. See `docs/csv-and-roles.md`.
- **Keep the Content Security Policy strict.** Do not add `unsafe-inline` or `unsafe-eval`. See `docs/security.md`.
  The inline theme script needs a hash or a nonce, or its own file: see `docs/styles.md`. Charts also work with
  Trusted Types: see `docs/charts.md`.
- **Read `docs/security.md` before you touch credentials or a session.**

## Before you finish

- Run the product's type check.
- Run the product's tests. For your own adapters, see `docs/testing.md`.
- Check the screen with the keyboard only.
- Check that every control has an accessible name.

## When the library seems wrong

First read the guide and the types again. If it still looks like a defect:

1. Reduce it to a minimal example. Use no product code, data, names or credentials.
2. Note the installed version, from `package.json` of the installed package.
3. Show the person the example and the text you would send.
4. Ask. Never send, open or publish anything without the person's explicit yes.

If they say yes, a bug goes to the [issue tracker](https://github.com/MassiveDataScope/loom-front/issues).

**A security problem never goes in a public issue**, discussion or pull request. It is reported privately, as
[SECURITY.md](https://github.com/MassiveDataScope/loom-front/blob/master/SECURITY.md) says, through
[private vulnerability reporting](https://github.com/MassiveDataScope/loom-front/security/advisories/new).
The same rule applies: only with the person's yes.
