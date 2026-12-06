# A review's instructions written by lilcaddie, not by the builder — investigation

## How it works today

**The review phase.** The feature loop's `review` phase is built by `reviewLoop` in `packages/harness/scripts/flows/lib.cjs` (line 1035) and shipped as `packages/harness/flows/feature/loops/feature.json`. Its gates are two `doc-complete` checks on `review.md`, `output-equals` on `review_verdict`, and `{type: 'evidence', kind: 'review'}`, which `lib.cjs` adds at line 478. The skill text (`lilcaddie-feature-review`) tells the session in the phase to read `spec.md`, `plan.md` and `architecture.md`, get the diff itself, write `review.md`, set the verdict and call `evidence_add` with kind `review`. Nothing asks for another session: the builder reviews its own work, or briefs a subagent in its own words.

**The audit phase.** `auditLoop` (`lib.cjs` line 1115) builds it. Its gates are `doc-complete` on `audit.md`, `ids-traced` (every `AC-` id of the spec appears in `audit.md`), `tasks-done` and `output-equals` on `audit_verdict`. It has no evidence gate. Its skill reads eight documents: the spec, plan, architecture, tests, review, security, accessibility and verification.

**Self-reported evidence.** `evidenceGate` in `packages/core/src/loop/gates.ts` (line 461) counts rows of the wanted kind added since the phase was entered (`gateContext` in `packages/core/src/engine/advance.ts` line 484 filters on `eventSeq > entry.seq`, which is what "this visit" means), and says in its message that they are "as the agent reported them". Any text passes.

**Evidence lilcaddie records itself.** This exists for commands. `observe` in `packages/core/src/engine/observe.ts` runs a command a gate of the phase names, then in one transaction emits `evidence.added` and inserts an `evidence` row with `source: 'observed'`, the command, the exit code and `fingerprint`: a hash of the working tree from `worktreeFingerprint` (`packages/core/src/orchestrator/worktree.ts` line 110), which leaves out files lilcaddie itself wrote (`writtenPaths`). `observedEvidenceGate` (`gates.ts` line 483) counts only rows whose source is `observed` and, unless `fresh: false`, whose fingerprint equals the tree's now. `evidenceIsRecorded` (`advance.ts` line 377) checks each row against its ledger event, so a row edited in the database does not count. The tool is `evidence_observe` in `apps/mcp/src/server.ts` (line 421) and the command is `lilcaddie observe` in `apps/cli/src/commands/record.ts` (line 33).

**Who may do a phase.** A phase may carry `by` and `apartFrom` (`packages/core/src/loop/definition.ts` lines 174 to 175); `turnOf` in `packages/core/src/engine/roles.ts` refuses an agent that passed a phase named in `apartFrom`. It tells sessions apart by a name a person gives them (`LILCADDIE_AGENT`). The feature loop does not use it.

**Where a run began.** `startRun` in `packages/core/src/engine/runs.ts` (line 64) reads `headCommit` and puts it in the `run.started` event as `head`; `startCommit` in `packages/core/src/engine/attach.ts` (line 25) reads it back, and is private to that file. `changedFromRef` in `worktree.ts` (line 312) lists the files that differ between a commit and the working tree, untracked files included. No function returns the text of a difference.

**How the flows are made.** The files under `packages/harness/flows/` are generated from `packages/harness/scripts/flows/*.cjs` by `pnpm --filter @lilcaddie/harness flows:generate`, and `flows:check` plus `packages/harness/src/flows_generated.test.ts` fail when they differ. `reviewLoop` and `auditLoop` are also called by the bug, migration and debt flows (`scripts/flows/bug-migration-debt.cjs` lines 803, 856, 1402, 1486).

## Relevant code

- `packages/core/src/engine/observe.ts` — `observe`, `freshnessFingerprint`: the pattern for evidence lilcaddie records itself; `freshnessFingerprint` can be called as it is.
- `packages/core/src/engine/engine.ts` — the `Engine` class: one method per operation; a new operation is added here.
- `packages/core/src/engine/context.ts` — input schemas, `requireActive`, `positionOf`, `emit`, `MAX_EVIDENCE_DATA_CHARS` (64,000): the instructions are longer than one evidence row's data may be.
- `packages/core/src/engine/attach.ts` — `startCommit`: the commit a run began on; would need to be shared rather than written again.
- `packages/core/src/engine/advance.ts` — `gateContext`, `evidenceIsRecorded`: what a gate can see of evidence, and the check of each row against the ledger.
- `packages/core/src/engine/roles.ts` — `assertTurn`: called by every operation that records for a phase.
- `packages/core/src/engine/README.md` — the table of modules; a new module is listed here.
- `packages/core/src/loop/gates.ts` — `evidenceGate`, `observedEvidenceGate`, `EvidenceRecord`, `GateContext`: where a review made from issued instructions would be judged.
- `packages/core/src/loop/definition.ts` — the gate schema (line 101) and its cross-checks (line 433).
- `packages/core/src/orchestrator/worktree.ts` — `git`, `changedFromRef`, `worktreeFingerprint`, `SAFE_GIT_OPTIONS`: git is run only from here.
- `packages/core/src/store/schema.ts` — `evidence` table, `EVIDENCE_SOURCES` (`reported`, `observed`), `artifacts` table.
- `apps/mcp/src/server.ts` — where tools are registered; `evidence_observe` is the nearest.
- `apps/mcp/src/observe_tool.test.ts` — how a tool of this kind is tested, through a real server and store.
- `apps/cli/src/commands/record.ts` — `observe`: the same operation at the command line.
- `apps/cli/src/commands/README.md` — the table of commands.
- `packages/harness/scripts/flows/lib.cjs` — `reviewLoop`, `auditLoop`, the review step text (line 584), the feature flow's phase list (line 948).
- `packages/harness/scripts/flows/feature-specs.cjs` — the skill text of each feature phase.
- `packages/harness/flows/feature/` — the generated loop and skills; never edited by hand.
- `packages/harness/src/flows.test.ts`, `flows_generated.test.ts` — the tests of the feature flow.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/` — what a person is told a review phase does.

## Constraints

- (a) Source is grouped by the part of the product it serves: `packages/core/src/engine/observe.ts`, `packages/core/src/orchestrator/worktree.ts`.
- (b) A test sits beside the code it tests: `apps/mcp/src/observe.ts` and `apps/mcp/src/observe.test.ts`; `packages/core/src/engine/roles.ts` and `roles.test.ts`.
- (c) TypeScript files are named in lower case with underscores, tests with the suffix `.test.ts`: `run_sessions.ts`, `observe_tool.test.ts`. Flow scripts are lower case with hyphens and end `.cjs`: `feature-specs.cjs`.
- (d) Code used by more than one package lives in `packages/shared/src` (for example `packages/shared/src/harness_ids.ts`); test helpers in `packages/testing/src/index.ts`.
- (e) `core` imports `shared` and never the reverse; `apps/mcp` and `apps/cli` import packages, and packages never import apps (`AGENTS.md`). Inside the engine, modules import downwards only (`packages/core/src/engine/README.md`).
- Every state change is one transaction holding the ledger event and its projection; rows of `events` are never updated (`AGENTS.md` rule 6). Changing the `events` table needs the owner's word; a new kind of event does not change the table.
- Outside data is parsed with zod, never cast; errors are `LilCaddieError` with a `code` and a `hint`; every size is bounded and the bound is named (`docs/ENGINEERING.md` D1, D6, D10, R4).
- Generated files are not edited by hand (`docs/ENGINEERING.md` N4): the flow is changed in `scripts/flows/` and generated.
- A closed set is an `as const` tuple with a derived union (`EVIDENCE_SOURCES`); a switch over it must be exhaustive (G4, D4).
- An inline lint exception, a skipped test and a new dependency are not allowed without the owner (`AGENTS.md`).

## Unknowns

- **The audit reads eight documents today, and the specification gives the reviewer two.** `audit.md` has one row per criterion "met with evidence", and the skill takes that evidence from `tests.md`, `review.md`, `security.md` and `verification.md`. With only the specification and the change, an auditor can judge each criterion against the code and the tests in the change, and cannot check that the earlier phases' documents agree. The specification's assumption covers the review ("judges fit against the code around the change"); it does not say what the audit loses. The architecture phase has to say, and the owner may want to decide.
- Whether a harness's subagent can call lilcaddie's tools, and so whether the reviewing session could ask for the instructions or record the review itself. Not confirmed for any harness; the specification assumes it cannot.
- Where the text of issued instructions is best kept. An evidence row's data is cut at 64,000 characters, and the instructions may hold 300,000. The `artifacts` table records files lilcaddie wrote by path and hash; whether a file under the feature's folder would then be left out of the fingerprint as `writtenPaths` does was read in `observe.ts` and not tried.
- Whether git's text of a difference is the same, byte for byte, on Windows and Linux for the same change (line endings, path separators, rename detection). AC-9 asks for the same text for the same change; it was not run on both.
- Whether the installed loops in a checkout pick up a regenerated flow without the owner running `trust` again. The earlier notes say changed definitions need it.
