# Honest verdicts — investigation

Read at `origin/develop` 229e2d0, on branch `feature/honest-verdicts`.

## How it works today

**Observed commands (AC-1 to AC-6).** `observe` in
`packages/core/src/engine/observe.ts` parses its input, finds the run's phase,
and asks `observableRun` (`packages/core/src/loop/definition.ts`) whether a gate
of the phase names the command; if not it throws `E_INVALID_INPUT` and stores
nothing. It then runs the command with `execCommand`, and only afterwards calls
`freshnessFingerprint(ctx)`, which is `worktreeFingerprint(ctx.root,
writtenPaths(ctx))`. No fingerprint or tree state is taken before the command.
Inside one `ctx.store.write` it re-checks that the run is still active and in
the same visit to the phase (`phaseEnteredSeq`), then emits `evidence.added`
with `source: 'observed'`, the command, exit code, fingerprint and `weak`, and
inserts the `evidence` row. So a record made from a run during which a file
changed carries the fingerprint of the tree after the change.

Gate judging already has the guard `observe` lacks. `judge` in
`packages/core/src/engine/advance.ts` takes `worktreeState(ctx.root)` before the
gates run; `movedWhileJudged` takes it again afterwards and returns the files
whose content hash differs, leaving out `writtenPaths(ctx)` (files lilcaddie
rendered that are still as written) and the `wrote` set the gates reported.
`advanceRun` drops a pass when that list is not empty and says so with
`treeMoved`, naming at most `MAX_MOVED_NAMED = 5` files.
`worktreeState` (`packages/core/src/orchestrator/worktree.ts`) returns `null`
outside a git repository, and both callers treat `null` as "cannot tell".

**The report (AC-7 to AC-15).** `artifactData` in
`packages/core/src/engine/run_artifacts.ts` builds the data every artifact
template renders from: ledger tip, run, loop, phases with each gate's `gate`,
`pass`, `evaluated`, `enforced` and the first line of its message, decisions,
evidence with its method, the review method, findings and outputs. It holds no
waivers, no break-glass rows, no repins and no accepted invariant changes. The
template `packages/harness/flows/feature/artifacts/feature-report.md` prints
each gate as `{{gate}}: {{pass | passfail}} — {{message}}`; `enforced` is in the
data and not printed.

A narrower "residue" already exists. `checksResidue` in
`packages/core/src/engine/residue.ts` returns the waivers a judging of the run
used (read from `gate_results.evidence.waivers`) and the evidence rows that
carry a `weak` caveat, at most `MAX_RESIDUE_ENTRIES = 50`, with the total.
`residueLines` prints it, passing every stored value through `oneLine`. It is
given in answer to a review record that states its method
(`evidenceAddedLines`), not at approval and not in the report.

**Approval (AC-16 to AC-19).** The `approve` command in
`apps/cli/src/commands/approval.ts` calls `sayWhatIsApproved(io, engine, runId)`
and then `engine.approveRun`. Nothing in that path reads `checksResidue`,
waivers or break-glass. `approveRun` is human-only through `assertHuman`
(`packages/core/src/engine/context.ts`).

**Pass messages (AC-20 to AC-24).** The command gate in
`packages/core/src/loop/gates.ts` passes with the message
`` `<run>` exited <code>. `` and no statement of what that shows. The evidence
gate does state its basis: `SELF_REPORTED` is appended to a pass on
agent-recorded evidence. `GateOutcome` and `GateResult` have no basis field;
`evidence` is a free record. Five shipped gate scripts put a `basis` key in
their evidence (`tests-run.mjs`, `tests-repeat.mjs`, `visual-check.mjs`,
`accessibility-check.mjs`, `slop-score.mjs` under
`packages/harness/flows/shared/gates/`), and `docs/GUIDE.md` "What a gate
proves" documents four values: `report`, `exit-code`, `command`, `files`.
`mutation-score.mjs` checks that the output named by `options.key` is a number
of at least `options.min`; with `options.command` set it runs it and checks only
the exit code. Its pass message is `Mutation score <n>% (at least <min>%
required).` and its evidence has no `basis`. `notApplicable` in
`packages/harness/flows/shared/gates/lib/work.mjs` already names the output and
its value: `Does not apply to this run: <key> is <value>.`

**Pins and drift (AC-25 to AC-35).** `currentPins` in
`packages/core/src/engine/context.ts` returns three short hashes: `policy`
(policy, invariants, approvers), `gates` (every file under `.lilcaddie/gates/`,
only when the loop uses a custom gate) and `artifacts` (the templates the loop
renders). `pinsSchema` is defined in the same file. `pinDrift` compares them
with `recordedPins(run)` and returns a sentence naming which of the three
changed; `positionOf` throws `E_DRIFT` with it. `recordedPins` returns `null`
when `runs.pins` is null or does not parse, and `pinDrift` then reports no
drift. `repin` in `packages/core/src/engine/runs.ts` is human-only, writes
`currentPins` to `runs.pins` and emits `run.repinned` with `from`, `to`, `by`
and `note`.

A phase can already hold files fixed, per phase: `protect` in `phaseSchema`
(`packages/core/src/loop/definition.ts`) is a list of globs that becomes an
`unchanged` gate with id `protect`. `snapshotPhase`
(`packages/core/src/engine/runs.ts`) hashes the matching files when the phase
is entered and stores them in the `phase.entered` event; `unchangedGate`
(`packages/core/src/loop/gates.ts`) fails when any was added, changed or
removed. This is a gate that fails and can be retried, not drift, it starts at
the phase and not at the run, and a person cannot accept a change to it with
`repin`. `loopSchema` is a `z.strictObject` with `name`, `version`,
`description`, `budget` and `phases`: an unknown top-level key is refused
today. `DEFINITION_PATHS` in `packages/core/src/project/trust.ts` lists only
paths under `.lilcaddie/`, and `packages/core/src/project/ci.ts` compares
exactly those with the base branch.

**Documents (AC-36 to AC-38).** `SECURITY.md` has "What lilcaddie defends, and
what it does not". `docs/GUIDE.md` has "Security at a glance" and "What a gate
proves". No file named for a threat model exists (searched for `THREAT` and
`threat-model` in file names; none under `docs/`). Two tests read documents
today: `packages/core/src/memory/drift.test.ts` and
`packages/core/src/activity/run_graph.test.ts`.

**Policy and projections (AC-39 to AC-44).** `decideAfterGates` in
`packages/core/src/loop/policy.ts` is a pure function of `GateDecisionInput`
returning one of six actions with a rule name. `projectionsMatch` in
`packages/core/src/engine/conformance.ts` walks `PROJECTIONS` (evidence,
outputs, approvals, memories, work_items, gate_results, break_glass) and counts
rows without an event and, where `everyEventHasARow`, events without a row. It
compares no field contents. `waivers` and `decisions` are tables in
`packages/core/src/store/schema.ts` and are not in `PROJECTIONS`. No
`fast-check` or other generator library is in any `package.json` or in
`pnpm-workspace.yaml`.

## Relevant code

- `packages/core/src/engine/observe.ts` — `observe`, `freshnessFingerprint`, `writtenPaths`, `withoutWritten`: where the before-and-after check belongs.
- `packages/core/src/engine/advance.ts` — `movedWhileJudged`, `treeMoved`, `MAX_MOVED_NAMED`: the existing comparison to reuse, today private to this file.
- `packages/core/src/orchestrator/worktree.ts` — `worktreeState`, `worktreeFingerprint`, `changedSince`, `WorktreeState`.
- `packages/core/src/engine/run_artifacts.ts` — `artifactData`: the report's data.
- `packages/core/src/engine/residue.ts` — `checksResidue`, `residueLines`, `Residue`, `ResidueEntry`, `MAX_RESIDUE_ENTRIES`: the existing residue to extend or sit beside.
- `packages/core/src/engine/waivers.ts` — `waiversInForce`, `listWaivers`, `unconfirmedWaivers`.
- `packages/core/src/engine/invariants.ts` — `activeBreakGlass`, `breakGlassFor`, `recordAcceptance` (`invariant.accepted`, `invariant.break-glass`).
- `packages/core/src/engine/runs.ts` — `repin`, `snapshotPhase`, `enterPhase`; `startRun` records the first pins.
- `packages/core/src/engine/context.ts` — `currentPins`, `pinDrift`, `recordedPins`, `pinsSchema`, `positionOf`, `phaseEntryPayloadSchema`.
- `packages/core/src/loop/definition.ts` — `loopSchema`, `phaseSchema`, `globSchema`, `parseLoop`, `loopJsonSchema`, `observableRun`.
- `packages/core/src/loop/gates.ts` — the command gate's pass message, `SELF_REPORTED`, `GateOutcome`, `GateResult`, `unchangedGate`, `hashFiles` use.
- `packages/core/src/loop/policy.ts` — `decideAfterGates`, `GateDecisionInput`, `classifyDecision`.
- `packages/core/src/engine/conformance.ts` — `PROJECTIONS`, `projectionsMatch`, `orphans`, `unprojected`.
- `packages/core/src/store/schema.ts` — the tables; `packages/core/src/store/ledger.ts` — event kinds.
- `packages/core/src/project/trust.ts`, `packages/core/src/project/ci.ts` — `DEFINITION_PATHS` and the CI comparison.
- `apps/cli/src/commands/approval.ts` — `approve`, `sayWhatIsApproved`.
- `packages/harness/flows/shared/gates/mutation-score.mjs`, `packages/harness/flows/shared/gates/lib/work.mjs` (`notApplicable`).
- `packages/harness/flows/*/artifacts/*.md` — the report templates; `feature-report.md` was read.
- `SECURITY.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md` — where the links go.
- Tests of this area today: `packages/core/src/engine/engine_assurance.test.ts` and `run_races.test.ts` (observe), `waivers.test.ts`, `report.test.ts`, `packages/harness/src/gates_still_catch.test.ts`, `packages/harness/src/false_blocks.test.ts`.

## Constraints

- (a) Source is grouped by the part of the product: `packages/core/src/engine/`, `packages/core/src/loop/`.
- (b) A test sits beside its code with the suffix `.test.ts`: `packages/core/src/engine/waivers.test.ts`, `packages/core/src/store/store.test.ts`.
- (c) Files are lower case with underscores: `run_artifacts.ts`, `engine_assurance.test.ts`. Shipped gate scripts are lower case with hyphens and `.mjs`: `mutation-score.mjs`, `tests-run.mjs`.
- (d) Code used by more than one package lives in `packages/shared/src/`; within the flows, in `packages/harness/flows/shared/gates/lib/`.
- (e) `core` imports `shared`, never the reverse; apps import packages, packages never import apps (AGENTS.md). Inside `core`, `engine/` does not import `project/` (a recorded decision of an earlier run).
- The word "residue" is taken: it means waivers used plus evidence caveats, capped at 50. The specification's residue is wider and capped at 200.
- The word "basis" is taken in gate evidence, with the values `report`, `exit-code`, `command`, `files`. The specification's `reported` is one letter from the existing `report`, which means the opposite: a tool's own report file.
- `loopSchema` and `phaseSchema` are strict objects: a new key is a schema change, and `loopJsonSchema` and the loop hash follow it.
- A `phase.entered` event already carries `snapshots` and, for a scoped phase, `tree`; `pinsSchema` reads `artifacts` as optional so older runs still parse.
- Every state change is one transaction of event plus projection (D8); the `events` table is not to be changed without asking.
- Adding a dependency needs the owner's approval (AGENTS.md, "Ask the user first").
- The specification names 10 files in AC-4 where the gate path names 5.

## Unknowns

- Whether a command a gate names writes files git does not ignore (a coverage or report file). `judge` excuses what gates say they wrote; `observe` has no such list, so AC-2 as written would refuse those commands. Finding out takes running each shipped flow's observable commands in a scratch repository.
- Whether the waivers, outputs, approvals and gate-result rows can be rebuilt from their events alone (AC-41, AC-44). The emit sites in `waivers.ts`, `records.ts` and `advance.ts` were not all read field by field.
- Which report templates besides `feature-report.md` exist and print gates; only that one was opened.
- How the documents are built into `site/docs.html`, and whether a new page under `docs/` needs an entry in `docs/README.md` or the viewer's docs list.
- Whether the viewer renders `artifactData` fields directly; AC text assumes it only shows the rendered file.
- `sayWhatIsApproved` was not opened; its output format is unread.
