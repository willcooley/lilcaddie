# Contributing

This applies to people and to agents alike.

## Setup

One command, with [mise](https://mise.jdx.dev) installed:

```sh
mise run setup   # pnpm, a Node and a JDK for the build, the dependencies, the build, and `lilcaddie demo` as a check
```

[`mise.toml`](mise.toml) names the three tools and three tasks (`setup`,
`update`, `verify`), and nothing else. mise runs them without asking first,
as `pnpm install` would. An agent asked to set the repository up does what
[`AGENTS.md`](AGENTS.md) says, and leaves installing mise to you.

Without mise, you need pnpm 10, JDK 25 (`JAVA_HOME`, or on the `PATH`) and Node
22.22.2 or newer, 24.15 or newer, or 26 or newer: jsdom, which the Clubhouse
page's tests run in, starts on nothing older. No C++ toolchain is needed.

```sh
pnpm install
pnpm build
```

Either way, Node 22.18 or newer has to be on your `PATH` afterwards: the Node
mise installs is for this folder only, and lilcaddie's launchers, hooks and
MCP server start `node` from whichever repository they are used in.

Later, `mise run update` takes the newest version: it pulls, installs what
changed and builds again (without mise: `git pull`, `pnpm install`,
`pnpm build`). Close harness sessions and the viewer first: they run from
this clone.
Then:

```sh
pnpm verify      # build, typecheck, lint, test, format check
```

It also needs a running Docker with Linux containers: the Clubhouse server's
tests use a real PostgreSQL, and fail rather than skip where there is none.

mise puts pnpm on your `PATH` only inside `mise run` and `mise exec`, unless
you have activated it in your shell: without that, `mise run verify`, or
`mise exec -- pnpm <command>`.

If mise itself fails, the pnpm commands above still work. One failure is
known: on Windows, where your profile folder is encrypted, mise stops with
"cannot move the file to a different disk drive". Point `MISE_DATA_DIR`,
`MISE_CACHE_DIR` and `MISE_STATE_DIR` at a folder that is not encrypted.

This path has been run on one Windows 11 machine. CI runs `mise run setup` on
Linux and Windows. `mise run update` has been run once, on Windows, against a
pull that changed `mise.toml`: it built with the Node and the steps the pulled
file named. It has not been run on Linux or macOS.

`pnpm verify` must exit 0 before a change is called done.

## Where things go

```
apps/        things that run          cli, mcp, clubhouse-api (the Clubhouse
                                      server), clubhouse-web (its page)
packages/    libraries and config     shared, standards, core, harness, ui, viewer,
                                      testing, typescript-config, oxlint-config
docs/        ENGINEERING (the rules), ARCHITECTURE (the design and its
             build status), ROADMAP (agreed work not yet built)
.lilcaddie/    this repository's own lilcaddie project
site/        the project's web page (GitHub Pages)
.github/     CI (`pnpm verify` on Linux, and on Windows without the
             Clubhouse server), the release, the Pages
             deploy, and the check that only `develop` goes to `main`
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
`tsconfig.json`, `tsconfig.build.json`, `oxlint.config.ts` — and a
`package.json` that declares every tool its scripts run, with shared versions
taken from the `catalog` in `pnpm-workspace.yaml`.

## Ask first

- Adding or upgrading a dependency.
- Changing the `events` table.
- Adding an exception to a lint rule.
- Committing, pushing or publishing.

## Who owns a contribution

lilcaddie is released under the MIT License ([`LICENSE`](LICENSE)); Chris
Cooley holds its copyright.
