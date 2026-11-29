# Contributing

This applies to people and to agents alike.

## Setup

Node 22.18 or newer and pnpm 10. No C++ toolchain is needed.

```sh
pnpm install
pnpm verify      # build, typecheck, lint, test, format check
```

`pnpm verify` must exit 0 before a change is called done.

## Where things go

```
apps/        things that run          cli, mcp
packages/    libraries and config     shared, core, harness, viewer, testing,
                                      typescript-config, eslint-config,
                                      oxlint-config (a manifest only, unused)
docs/        ENGINEERING (the rules), ARCHITECTURE (the design and its
             build status), ROADMAP (agreed work not yet built)
.looprig/    this repository's own looprig project
site/        the project's web page (GitHub Pages)
.github/     CI (`pnpm verify` on Linux and Windows) and the Pages deploy
```

Each package has a README saying what it is for and how to extend it, and so
does each folder of the engine; [`docs/README.md`](docs/README.md) lists
them. Imports
point one way: apps may import packages, packages never import apps, and
`shared` imports nothing from the repository.

## Making a change

1. Read [`docs/ENGINEERING.md`](docs/ENGINEERING.md). It is binding.
2. Find the package the change belongs to; its README says how to add to it.
3. Write the test with the change. A bug fix comes with a test that fails
   without it.
4. `pnpm verify`.

A new package starts from three small files copied from an existing one —
`tsconfig.json`, `tsconfig.build.json`, `eslint.config.js` — and a
`package.json` that declares every tool its scripts run, with shared versions
taken from the `catalog` in `pnpm-workspace.yaml`.

## Ask first

- Adding or upgrading a dependency.
- Changing the `events` table.
- Adding an exception to a lint rule.
- Committing, pushing or publishing.

## Who owns a contribution

looprig is not open source ([`LICENSE`](LICENSE)); Chris Cooley owns it. A
change is accepted only on these terms, and offering one means you agree to
them:

- You wrote it, or have the right to offer it, and it holds nothing that
  belongs to an employer or anyone else who has not agreed.
- You assign your rights in it to Chris Cooley. Where the law does not allow
  that, you give Chris Cooley a perpetual, worldwide, irrevocable,
  royalty-free licence to use, change, distribute and relicense it on any
  terms.
- You get no right in looprig beyond what `LICENSE` gives everyone.
