# Architecture map — investigation

Read at `bbfb77c` (develop's tip on 2026-12-22), on the branch
`run/architecture-map`.

## How it works today

**There is no architecture page.** The dashboard's pages are the 16 names in
`PAGES` (`packages/viewer/src/web/route.ts`), grouped into five areas in
`AREAS` (`packages/viewer/src/web/app.tsx`). None shows what an application is
made of. Two searches (`architecture`, and `graph` in the viewer) found only
the graph of one run and the Mermaid drawing of documents.

**The facts exist, as text for agents.** `refreshCodeMap`
(`packages/core/src/codemap/codemap.ts`) lists the source tree, parses changed
files and keeps three tables (`indexed_files`, `code_symbols`, `code_refs` in
`packages/core/src/store/schema.ts`). `relinkImports` resolves each import to a
file (`code_refs.target_file`) or leaves it null. The same call refreshes the
application profile (`refreshProfile`, `packages/core/src/profile/profile.ts`):
packages, entry points, commands, documents.

`readAppContext` (`packages/core/src/profile/app_context.ts`) joins them:
`packageLinks` counts the files of one package that import another, at most 40
links; `hubFiles` gives the 8 most imported files; `recallByKeyPrefix` adds the
`app-*` notes. The MCP tool `app_context` (`apps/mcp/src/server.ts`) and
`lilcaddie context` (`apps/cli/src/commands/map.ts`) print it. Nothing works
below the package: no links between folders, no circles, no file lengths.

**Written knowledge is a memory.** The five `APP_NOTE_KEYS` hold purpose,
architecture, conventions, workflow and pitfalls. `Engine.writeMemory` refuses
an agent an `app-*` key outside the `onboard` loop. A memory with a `path:`
scope records the hash of each file it covers (`coveredFiles`), and a recall
returns those that changed as `stale`
(`packages/core/src/memory/memory.ts`). There is no notion of a feature or a
walkthrough.

**A proposal that waits for a person is a decision with no run.** Two kinds
exist: `learning` (`packages/core/src/engine/learning.ts`) and `retirement`
(`packages/core/src/engine/retirement.ts`). Each inserts a `decisions` row
with `status: 'pending-approval'`, `runId: null` and a
`decision.recorded` event that holds the draft. `settleDecision`
(`packages/core/src/engine/records.ts`) branches on `decision.source` when a
person approves, and reads the draft back from the ledger, not from the row.
The dashboard does not show them: `stateView`
(`packages/viewer/src/snapshot.ts`, `waiting`) lists only the decisions of
runs.

**No rule result is kept outside a run.** The `standards` gate records its
results in a run's gate evidence. `lilcaddie standards check`
(`previewStandards`, `packages/core/src/engine/standards_preview.ts`) runs the
rule packs' checks and says "Nothing was recorded". Lint messages carry the id
of the rule they enforce, as `[D1] …`, for nine rules in
`packages/oxlint-config/index.js`, `plugin.js` and `no_inline_config.js`;
nothing collects them. No code reads the rules out of `AGENTS.md` or
`docs/ENGINEERING.md`.

**Rules are written in three layouts here.** `docs/ENGINEERING.md`: a heading
`### D1 — title`, then `_Enforced by: **lint** …_` (37 headings).
`docs/agent-instructions/lilcaddie/conventions.md`: a list item
`- **R-1** text` (44). `AGENTS.md`: numbered or bulleted items, some ending in
ids in brackets, such as `(D1, R-17)`.

**The dashboard draws networks in two ways.** `Track`
(`web/track.tsx`) and the agents page (`web/agents_page.tsx`) use
`@xyflow/react`, already a dependency, with positions worked out by hand (a row,
a ring). `RunGraph` (`web/run_graph.tsx`) is a canvas with a hand-made stage,
which a keyboard cannot enter. No layout library is installed.

**How a page gets data.** `startViewer`
(`packages/viewer/src/server.ts`) answers `GET /api/…`. A request with a wrong
host gets 403, one without the key gets 401, before any handler. It opens the
project with `openProject(checkout, {actor: 'viewer', createStore: false})`,
reads, and closes. `lately` keeps an answer for 8 seconds. The page parses each
answer with the zod schema of `src/api.ts` (`read`, `web/client.ts`).
`useWatched` reads its views together at every change; `useSandbox` is the one
view with a hook of its own. The viewer never refreshes the code map: a search
of `packages/viewer/src` finds no call of `refreshCodeMap`.

### What the real data looks like

Measured on this repository with the built engine (evidence record of this
phase):

| What                                                                    | Result                            |
| ----------------------------------------------------------------------- | --------------------------------- |
| Source files, without `.lilcaddie/`                                     | 744                               |
| Packages, the root included                                             | 11                                |
| Modules (folders holding source files)                                  | 49                                |
| Resolved file-to-file imports                                           | 2,986                             |
| Module-to-module links, test files left out                             | 132                               |
| Imports not resolved                                                    | 2,259                             |
| Largest module                                                          | `packages/harness/src`, 100 files |
| Groups of modules that import in a circle                               | 6                                 |
| Files longer than 800 lines                                             | 55, of which 26 are not tests     |
| Refresh / context / reading the graph / working out circles and lengths | 282 / 38 / 28 / 103 ms            |

So AC-12 (at most 40 parts drawn) is met by packages and by modules of one
package, and matters for files: `packages/harness/src` holds 100.

## Relevant code

To change:

- `packages/core/src/store/schema.ts` — `DECISION_SOURCES` gains whatever a proposal needs; any new table is declared here.
- `packages/core/drizzle/` — generated migration, if a table or column is added.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS`, if a new kind of event is recorded.
- `packages/core/src/engine/engine.ts` — the methods the page, the tools and the command line call.
- `packages/core/src/engine/records.ts` — `settleDecision`, where an approved proposal takes effect.
- `packages/core/src/engine/wording.ts` — `TOOL_COMMANDS`, the command that stands for each MCP tool.
- `packages/core/src/index.ts` — the exports.
- `packages/viewer/src/api.ts` — `API` paths and the schema of the view.
- `packages/viewer/src/server.ts` — the route that answers it.
- `packages/viewer/src/web/route.ts` — `PAGES`, `Route`, `parseRoute`, `formatRoute`.
- `packages/viewer/src/web/app.tsx` — `AREAS`, `routeTo`, and showing the page.
- `packages/viewer/src/web/client.ts` — reading the view, as `useSandbox` does.
- `apps/mcp/src/server.ts` — the agents' tools.
- `apps/cli/src/commands/map.ts` — the command line's equivalents.
- `packages/viewer/src/docs/sections/commands.ts`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/viewer/README.md` — where tools, commands and pages are documented; `site/docs.html` is generated from the first.

To call instead of writing again:

- `refreshCodeMap`, `listSourceTree`, `mapPath`, `chunks` — `packages/core/src/codemap/codemap.ts`.
- `readProfile`, `compareText` — `packages/core/src/profile/profile.ts`. `packageOf` in `app_context.ts` finds a file's package and is not exported.
- `writeMemory`, `recallForPaths`, `recallByKeyPrefix`, `coveredFiles`, `staleNote` — `packages/core/src/memory/memory.ts`.
- `eventAt` — `packages/core/src/store/ledger.ts`, for reading a draft back.
- `emit` — `packages/core/src/engine/context.ts`.
- `trustProblem` — `packages/core/src/project/trust.ts`.
- `previewStandards` — `packages/core/src/engine/standards_preview.ts`.
- `truncate`, `oneLine`, `withoutSecrets`, `pageLimit`, `canonicalJson`, `sha256`, `isInside` — `packages/shared`.
- `Page`, `PageHeader`, `Section`, `Empty`, `Notice`, `CommandLine`, `ToneBadge` — `packages/viewer/src/web/kit.tsx`; `ui/index.ts` for buttons, tables, tabs and badges.
- `packages/harness/flows/shared/gates/lib/sarif.mjs` reads SARIF reports, but it is a gate script copied into projects, and the engine cannot import it.

Tests of the same kind:

- `packages/core/src/codemap/codemap.test.ts`, `packages/core/src/profile/profile.test.ts` — a real store in a temporary folder with fixture files.
- `packages/core/src/engine/retirement.test.ts`, `learning.test.ts` — a proposal, then its approval.
- `packages/viewer/src/server.test.ts` — a real viewer on a free port.
- `packages/viewer/src/web/route.test.ts`, `run_graph_scene.test.ts` — pure functions behind a page.
- `apps/mcp/src/server.test.ts`, `apps/cli/src/cli_map.test.ts` — the tools and commands.

The closest existing feature is the run graph: data worked out in
`packages/core/src/activity/run_graph.ts`, sent by `runDetailView`, turned into
a scene by the pure `web/run_graph_scene.ts`, and drawn by `web/run_graph.tsx`.

## Constraints

**Arrangement.**

- (a) Source is grouped by the part of the product it serves:
  `packages/core/src/codemap/`, `packages/core/src/standards/`. Inside the
  viewer it is grouped by side: `packages/viewer/src/fleet.ts` (server),
  `packages/viewer/src/web/fleet_page.tsx` (page).
- (b) A test sits beside what it tests: `packages/core/src/memory/drift.ts` and
  `drift.test.ts`; `packages/viewer/src/web/route.ts` and `route.test.ts`.
- (c) Files are `lower_snake_case`, pages end in `_page.tsx`:
  `packages/core/src/profile/app_context.ts`,
  `packages/viewer/src/web/agents_page.tsx`.
- (d) Shared code lives in `packages/shared/src/text.ts` and, for tests,
  `packages/testing/src/index.ts`.
- (e) `packages/viewer/src/server.ts` and `apps/mcp/src/server.ts` import
  `@lilcaddie/core`; `packages/core` imports only `@lilcaddie/shared` and
  `@lilcaddie/standards`, never a package above it (R2). Inside core,
  `engine/` does not import `project/`; `packages/core/src/project/project.ts`
  imports the engine. (An earlier decision states this rule; the measured
  circle guard, project, engine shows it does not hold today.)

**Rules that bind this work.** Ask before a dependency (N5), and before
changing the `events` table. Every state change is one transaction, event plus
projection (D8). Outside data is parsed (D1), including the stored JSON. Lists
are bounded (D10). One clock and one id source (D9). Colours come only from
`theme.css`; components from `web/ui/` and `kit.tsx`.

**The page's security policy** (`SECURITY_HEADERS`, `server.ts`) allows scripts
from the viewer alone (`script-src 'self'`), so a layout worker made from a
`blob:` address would be refused.

**The viewer starts no program** (`packages/viewer/README.md`, and AC-49).

**Approval is a person's.** `assertHuman` in the engine refuses inside an
agent's process (`agentEnvMarker`, `packages/shared/src/env.ts`).

**Limits of the import data.** C# and Go resolve no imports, TypeScript path
aliases are not resolved, and a Rust workspace's crates do not see each other
(`ImportResolver`, and `packages/core/src/codemap/README.md`). A map of such an
application has missing connections, and 2,259 imports here are unresolved,
most of them libraries. The page has to say so.

**File length is not stored.** `indexed_files` holds bytes. `code_symbols` has
the last line of each definition, which is not the length of the file. AC-29
needs either the file read or a new column.

**Notes are capped at 2,000 characters** (`MAX_MEMORY_CHARS`), as AC-57 is.
`recallByKeyPrefix` returns at most 100 and `readAppContext` at most 12.

**Tests that fail before any change.** In this session 3 tests fail on
untouched code: `codemap.test.ts` ("leaves out a superseded memory") and
`profile.test.ts` ("says the notes are missing, then current, then stale…",
"leaves out a superseded note and one in another scope"). Each writes over a
keyed note, which `Engine.writeMemory` refuses an agent
(`mustNameReplaced: callerAgent(…) !== null`), and the tests run in an agent's
process.

**Documents that disagree with the code.**

- `packages/core/src/codemap/README.md` says lilcaddie "leaves out graphify's
  clustering … and its viewer". `RunGraph` already draws the code map's files,
  grouped by folder.
- `docs/ENGINEERING.md` R2 lists the direction of imports between packages;
  nothing states or checks one between folders, where 6 circles exist.

## Unknowns

- Whether the three failing tests pass outside an agent's process. Not tried:
  the guard refuses an agent that clears the marks of one. A person's own run
  of `pnpm --filter @lilcaddie/core test` would show it.
- How long the graph takes for 5,000 files (AC-60). Measured only at 744, where
  reading and working it out took 131 ms. A generated tree of 5,000 files would
  tell.
- What Oxlint's JSON output holds for a finding. It was run on
  `packages/shared`, which has none; a fixture that breaks a rule would show
  it.
- How rules files are laid out in other people's repositories. Only this one's
  were read.
- How readable a diagram of 40 parts is at 360 pixels (AC-16). It needs a
  picture.
