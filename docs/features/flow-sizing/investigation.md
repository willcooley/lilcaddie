# The process fits the change — investigation

Read from the code on `origin/develop` at `229e2d0`, in this checkout.

## How it works today

**What `init` and `setup` install.** `scaffoldProject` in
`apps/cli/src/commands/project.ts` writes the example loop, then installs the
one flow named by the constant `DEFAULT_FLOW` (`'feature'`) through
`installFlow`, passing only the test command it read from the application
profile, then calls `ensureOnboardFlow`. It returns the variables the flow was
installed with. The `init` command prints what was made and ends with "Next:
lilcaddie start example". `setup` in `apps/cli/src/commands/setup.ts` calls the
same `scaffoldProject`, and its closing lines offer `start example` and then
`start feature`. Run in an empty git repository, `init` left three loops:
`example`, `feature`, `onboard`.

**Scanners.** A flow's manifest gives each scanner command a default
(`packages/harness/flows/quick/flow.json`: `sast_command`, `sca_command`,
`secrets_command`). `installFlow` in `packages/harness/src/flows.ts` takes a
variable from what it is given, otherwise the default. `missingPrograms` in the
same file takes the first word of each `*_command` variable and looks for it on
the PATH. `reportMissingPrograms` in `apps/cli/src/commands/flow.ts` prints the
missing ones and says "The phases that run them will stop and say so until they
are installed", and how to install again with `--no-scanners`. `flow install
--no-scanners` already installs with every scanner variable set to the empty
string (`SCANNER_VARIABLES`). `scaffoldProject` never does that. In the gate,
`packages/harness/flows/shared/gates/security-scan.mjs`, a tool whose command
is empty is listed as "Not run, by the loop file's choice" and does not fail
the gate; a command that cannot start fails it with "is not installed".

**Starting.** The `start` command in `apps/cli/src/commands/run.ts` takes the
loop from `required(args, 0, 'the loop name')`, which throws a usage error when
it is absent (`apps/cli/src/command.ts`). Run here: "lilcaddie: Missing the
loop name.", exit 1. `engine.startRun` refuses while a run is live unless
`--force`. The `loop_start` tool in `apps/mcp/src/server.ts` requires `loop`.

**The size gate.** `packages/harness/flows/shared/gates/change-size.mjs` reads
`context.changes()`, drops paths under its `ignore` option, fails on any path
matching its `sensitive` list, then fails when more than `maxFiles` remain.
`changes()` is built in `packages/core/src/engine/advance.ts`: it reads the
tree recorded when the phase was entered (`phaseEntry` in
`packages/core/src/engine/context.ts`) and returns `changedSince(root,
entry.tree)` from `packages/core/src/orchestrator/worktree.ts`, less the files
gates wrote. A tree is recorded at phase entry only when the phase has a
`scope` gate, which a phase gets from `allow`: `snapshotPhase` in
`packages/core/src/engine/runs.ts`. That is why `quick`'s build and check
phases both carry `allow: ["**"]`, and why `quick`'s plan phase records no
tree. So the gate counts per phase. Nothing records the tree at the start of a
run. The first `quick` run by a model (`r_mxtfp7wx368f18`) shows it: its check
phase reported "0 file(s) changed" after the build phase had changed four.

**How a flow is made.** Flows are generated, not written by hand:
`packages/harness/scripts/flows/generate.cjs` requires one script per flow and
writes `packages/harness/flows/<name>/` (loop, manifest, skills, commands,
artifacts), formatted with Prettier; only `flows/shared/gates` is hand-written.
`flows_generated.test.ts` fails when the committed files differ from what the
scripts produce. `quick.cjs` is the smallest: a `PHASES` array, each entry with
the loop's phase and a skill specification rendered by `renderSkill` from
`lib.cjs`. `lib.cjs` also exports the phase builders the long flows share
(`buildLoop`, `runTestsLoop`, `reviewLoop`, `verifyLoop`, `auditLoop`,
`securityLoop`, `accessibilityLoop`, `shipLoop`), the gate helpers
(`gatesFor`), `TEST_GLOBS` for protecting tests, and `VARIABLES`.

**The separate reviewer.** Only `feature` has one. Its review phase carries
`reviewer: {template, spec, document, exclude}` and an `instructed` gate; the
template is an artifact, `feature-review-instructions`, in
`packages/harness/flows/feature/artifacts/`. `lib.cjs` builds it with
`reviewerInstructions` and `FEATURE_REVIEWER`. `bug` has a review phase without
a reviewer.

**What counts the flows.** `packages/harness/src/flows.test.ts` holds the list
`FLOWS` of sixteen names and tests "are these sixteen" and "all sixteen install
side by side". `README.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` and
`packages/harness/README.md` say sixteen; `docs/GUIDE.md` and `site/index.html`
say nine (corrected on the unmerged branch `run/guide-flow-count`).

## Relevant code

- `apps/cli/src/commands/project.ts` — `DEFAULT_FLOW`, `scaffoldProject`,
  `reportTestCommand`, `reportDefaultFlowTools`, the `init` command: what is
  installed and what is printed.
- `apps/cli/src/commands/setup.ts` — calls `scaffoldProject`; the closing
  "Next:" lines.
- `apps/cli/src/commands/flow.ts` — `reportMissingPrograms`, and
  `--no-scanners`, which already clears scanner variables: reuse, do not write
  again.
- `packages/harness/src/flows.ts` — `installFlow`, `listFlows`,
  `missingPrograms`, `SCANNER_VARIABLES`: reuse all four.
- `apps/cli/src/commands/run.ts` — the `start` command.
- `apps/cli/src/command.ts` — `required`, `nonEmpty`.
- `packages/harness/flows/shared/gates/change-size.mjs` — the size gate.
- `packages/core/src/engine/advance.ts` — the gate context, `changes()`.
- `packages/core/src/engine/runs.ts` — `beginRun`, `enterPhase`,
  `snapshotPhase`: where a tree is recorded.
- `packages/core/src/engine/context.ts` — `phaseEntry`,
  `phaseEntryPayloadSchema`, `PhaseSnapshot`.
- `packages/core/src/loop/gates.ts` — the `GateContext` interface; the types
  custom gates are given come from it.
- `packages/core/src/orchestrator/worktree.ts` — `worktreeState`,
  `changedSince`: reuse.
- `packages/harness/scripts/flows/quick.cjs` — the pattern for a small flow's
  script; its `MAX_FILES` and `SIZE`.
- `packages/harness/scripts/flows/lib.cjs` — shared phase builders, `gatesFor`,
  `reviewerInstructions`, `TEST_GLOBS`, `VARIABLES`, `renderSkill`, `out`.
- `packages/harness/scripts/flows/generate.cjs` — where a new flow's script is
  required.
- `packages/harness/flows/` — generated output; a new `task/` folder, and
  `quick/` regenerated.
- `packages/harness/src/flows.test.ts`, `flows_quick.test.ts`,
  `flows_generated.test.ts` — how flows are tested: installed into a temporary
  git repository and driven end to end with stand-in commands.
- `apps/cli/src/cli.test.ts` — tests `init`'s output ("Next: lilcaddie start
  example"); `apps/cli/src/setup.test.ts` — `setup`.
- `packages/core/src/engine/*.test.ts` — engine tests beside the code.
- `README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`,
  `packages/harness/README.md`, `packages/viewer/src/docs/sections/*.ts`,
  `site/index.html`, and the generated `site/docs.html` — where flows, the
  first run and the status table are described.

## Constraints

- (a) Source is grouped by role inside each package, then by subject:
  `packages/core/src/engine/advance.ts`, `apps/cli/src/commands/run.ts`.
- (b) A test sits beside the code it tests: `packages/harness/src/flows.ts`
  and `packages/harness/src/flows.test.ts`;
  `packages/core/src/orchestrator/routes.ts` and `routes.test.ts`.
- (c) File names are lower case with underscores and the suffix `.test.ts` for
  tests: `flows_quick.test.ts`, `git_record.ts`. Generator scripts and gates
  use hyphens: `bug-migration-debt.cjs`, `change-size.mjs`.
- (d) Code used by more than one package lives in `packages/shared/src/` and
  `packages/testing/src/`; gates several flows share live in
  `packages/harness/flows/shared/gates/`.
- (e) `core` imports `shared` and never the reverse; `harness` imports `core`
  and `shared`; apps import packages and packages never import apps
  (`AGENTS.md`). Inside `core`, `engine/` never imports `project/`.
- Generated flow files are never edited by hand; the script is edited and
  `pnpm --filter @lilcaddie/harness flows:generate` run.
- Every state change is one transaction with its ledger event; the `events`
  table is not to change (`AGENTS.md`). A new field in an event's payload is
  not a table change.
- No new dependency. No inline lint exception. Named exports, `readonly`,
  `.js` on relative imports, errors as `LilCaddieError` with a hint
  (`docs/ENGINEERING.md`).
- `site/docs.html` is generated from `packages/viewer/src/docs`, and a test
  fails when it is stale.
- A flow installed in a repository is that repository's own copy: changing a
  shipped flow changes nothing in repositories that already installed it. This
  run itself uses a `feature` flow installed on 3 December.
- `flow install --force` is refused when nobody is at a terminal.

## Unknowns

- Whether a custom gate file in an already-installed project keeps working
  when the gate context gains a method: it should, since gates are plain
  functions given the context, but no test was read that proves it.
- Whether `scaffoldProject`'s callers in tests rely on `feature` being the
  only flow installed beside `onboard`; the tests were listed, not all read.
- Where the dashboard's guide (`packages/viewer/src/docs/sections/`) repeats
  each sentence of `docs/GUIDE.md` that must change; only the flows topic was
  located.
- How long installing three flows adds to `init`; not measured.
- Whether the reviewer's instruction template can be shared between `feature`
  and a second flow or must be emitted per flow; `lib.cjs` builds it for
  `feature` by name.
