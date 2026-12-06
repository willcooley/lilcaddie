# lilcaddie — instructions for agents

lilcaddie is the control plane for coding agents: loop state, gates,
routing and memory held in SQLite **outside** the agent harness, so the same
work continues across Claude Code, Codex, OpenCode, Gemini CLI and GitHub
Copilot CLI.

**Not all of it is built.** The engine, the MCP server, the CLI and the hook
adapters, `sync`, `setup`, the flows and the viewer exist; the sandbox is
built, its MCP server has served one real session from a container, and
Claude Code has worked inside it, in a throwaway repository on Windows; no
other harness has. The autonomous driver (`lilcaddie run`) is built for the
sandbox only and has driven Claude Code there through two small loops. Read the
status table in `docs/GUIDE.md` before assuming a feature exists. Each package
has a README saying what it is for and how to add to it, and so does each
folder of the engine; read the one for the code you are changing.
`docs/README.md` lists them.

## Before your first edit

Read `docs/ENGINEERING.md`. It is binding, and it is specific: Google
TypeScript style, how outside data and failure are handled, and one source
of truth per fact, each as numbered rules with
do/don't examples from this codebase. Lint errors carry the rule id (`[D1]`).

## Setting up a fresh clone

If you are asked to set this repository up, take the first of these that
applies, at its root:

1. **mise is installed**: one command.

   ```sh
   mise run setup        # installs pnpm and a Node for the build, the dependencies, builds, and runs the demo as a check
   ```

2. **No mise, but Node 22.18 or newer and pnpm 10 are on the `PATH`**:

   ```sh
   pnpm install --frozen-lockfile && pnpm build
   ```

3. **Neither**: stop and tell the person what is missing. Installing a
   program is theirs to do; mise's own page says how
   (<https://mise.jdx.dev/installing-mise.html>).

After `mise run setup`, pnpm is on the `PATH` only inside mise: where a
command below is not found, run it as `mise exec -- pnpm …`, or
`mise run verify` for `pnpm verify`.

- **Never run** `lilcaddie install`, `trust`, `approve` or `reject`. They are
  for a person at a terminal: when the build is done, tell the person to run
  `node apps/cli/dist/lilcaddie.js install --add-to-path`, with Node 22.18 or newer on
  their `PATH`.
- **Do not run `mise run update`**, which pulls and rebuilds. The session you
  are in runs lilcaddie's MCP server and hooks from this clone's build, so
  rebuilding it is for the person, with their sessions closed.
- **An install that fails is reported, not worked around**: do not add a
  dependency, allow an install script or loosen `pnpm-workspace.yaml` to get
  past it.

## Commands

```sh
pnpm install          # no C++ toolchain needed; better-sqlite3 ships prebuilt binaries
pnpm verify           # build + typecheck + lint + test (Turborepo), then format check
pnpm format           # Prettier owns formatting; never format by hand
pnpm --filter @lilcaddie/core test
pnpm --filter @lilcaddie/core db:generate   # after editing src/store/schema.ts
```

## The rules you may not break

1. **Never switch off a check.** An inline `oxlint-disable` or `eslint-disable`
   comment fails lint here. No `@ts-ignore`. Do not relax
   `packages/typescript-config` or `packages/oxlint-config`. Do not skip,
   weaken or delete a failing test. Fix the code. (N1)
2. **`pnpm verify` exits 0 before you say "done"**, run after your last edit. (N2)
3. **Report what happened**: failures with their output, anything you did not
   run as not run. (N3)
4. **Parse external data; never cast it.** No `JSON.parse(x) as T`. (D1)
5. **Validate before you acquire a resource; release it on every path**, and
   test the failure path. (D2)
6. **Every state change is one transaction: ledger event plus projection.**
   Never `UPDATE`/`DELETE` on `events`. (D8)
7. **One clock, one id source**: `nowIso()`, `newId()`, `canonicalJson()`. (D9)
8. **One source of truth per fact**: derive row types from the Drizzle schema,
   types from zod schemas, unions from `as const` tuples. (R1)
9. **Named exports only**; `interface` for shapes; `readonly` by default; no
   `any`, no `!`. (G1, G3, G7)
10. **Errors are prompts**: `LilCaddieError` with a `code` and a `hint` saying
    what to do next; keep the `cause`. (D6)

## Ask the user first

- Adding or upgrading a dependency, or letting one run install scripts. (N5)
- Changing the `events` table. It is the most expensive thing here to change.
- Adding an exception to a lint rule.
- Committing, pushing, or publishing anything.

## Layout

```
apps/mcp                     the MCP server (`lilcaddie-mcp`), built on the official SDK
apps/cli                     the command line (`lilcaddie`); the human-only commands live here
packages/shared              zero-dependency primitives: errors, hashing, globbing, ids, env, text, the theme
packages/core                the engine: store, loops, gates, orchestrator, memory, artifacts
packages/harness             hook adapters for Claude Code, Codex, Gemini CLI, OpenCode, Copilot CLI; sync, setup, flows
packages/viewer              the live web viewer (`lilcaddie view`): server, JSON API, and a React app
packages/testing             mechanical helpers shared by the test suites (private)
packages/typescript-config   the one tsconfig every package extends
packages/oxlint-config       the one Oxlint config every package extends, and its two local rules
docs/README.md               the index of every document and README
docs/ENGINEERING.md          the rules
docs/ARCHITECTURE.md         the design, and what is built versus only designed
docs/ROADMAP.md              agreed work that is not built, in order
docs/design/reference-js     leftover notes from the first draft (do not import)
site/index.html              the project's web page (GitHub Pages); keep it true to docs/GUIDE.md
site/docs.html               the guide, written from packages/viewer/src/docs; never edit it by hand
site/run-graph.js            the run's graph on the web page, bundled from the viewer's drawing code; never edit it by hand
mise.toml                    the tools a build needs and the `setup`, `update` and `verify` tasks; a test holds it to package.json
CONTRIBUTING.md              setup, where things go, what to ask first
```

Imports point one way: `core` may import `shared`; never the reverse. Apps may
import packages; packages never import apps. A package declares every tool its
scripts run, with shared versions taken from the `catalog` in
`pnpm-workspace.yaml`.
