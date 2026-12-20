# Honest verdicts — architecture

## Approach

Nothing new is built where something that exists can be called. The tree
comparison that already guards gate judging is shared with `observe`. The
wider residue is one new function in the file that holds the narrower one, read
by three callers: the report data, the approval prompt and a `residue` command.
Basis is not a new column or type on a gate result: it is the `basis` key that
five shipped gate scripts already put in their evidence, now also written by
the gates built into the engine. Meaning files are a fourth field of the run's
pins, hashed with the function that snapshots protected files, so drift and
`repin` work unchanged. The rebuild comparison is one more conformance check.
No table changes, no event kind is added, and the `events` table is untouched.

## Components

- `packages/core/src/engine/observe.ts` — runs an observed command; now compares the tree before and after it. Changed. It also becomes the home of `movedBetween`, the comparison `advance.ts` used privately.
- `packages/core/src/engine/advance.ts` — imports `movedBetween` in place of its own copy. Changed; behaviour the same.
- `packages/core/src/loop/gates.ts` — built-in gates write `basis` into their evidence; the command gate's pass message says it was judged by exit code only. Changed.
- `packages/harness/flows/shared/gates/mutation-score.mjs` — states that the score is the agent's. Changed.
- `packages/harness/flows/shared/gates/lib/work.mjs` — `notApplicable` states that the output's value is the agent's. Changed; it still returns a string or `null`, so every caller keeps working.
- The sixteen gate scripts under `packages/harness/flows/shared/gates/` that call `notApplicable` — each returns the new `notApplicableOutcome` from `lib/work.mjs`, so a pass decided by an agent-set output carries `basis: 'reported'` in its evidence. Changed; each still passes for the same inputs with the same kind of result.
- `packages/core/src/engine/residue.ts` — gains `runResidue` and `runResidueLines` beside `checksResidue` and `residueLines`, which stay as they are. Changed.
- `packages/core/src/engine/run_artifacts.ts` — `artifactData` gains `exceptions` and a `basis` per gate. Changed.
- `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts` — expose `runResidue`. Changed.
- `packages/harness/scripts/flows/lib.cjs` — the shared report layout prints basis, "not enforced" and an "Exceptions" section; the twelve report templates are generated from it. Changed.
- `apps/cli/src/commands/approval.ts` — `approve` prints the residue first; a `residue` command prints it alone. Changed.
- `packages/core/src/loop/definition.ts` — a loop may carry a `meaning` list. Changed.
- `packages/core/src/engine/context.ts` — pins gain `meaning`; `pinDrift` names the file. Changed.
- `packages/core/src/engine/runs.ts` — `startRun` refuses more than 500 matched files. Changed.
- `packages/core/src/engine/rebuild.ts` — works out, from events alone, what each row of six tables should hold. New.
- `packages/core/src/engine/conformance.ts` — one more check, calling `rebuild.ts`. Changed.
- `packages/core/src/loop/policy_model.ts` — states the loop policy as an ordered table of rules, for the generated-case test to compare `decideAfterGates` with. New.
- `docs/THREAT_MODEL.md` — states what a passed run guarantees, what is trusted, and the known holes. New.
- `SECURITY.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `site/docs.html` — links and reference text. Changed.
- `packages/viewer/src/docs/sections/commands.ts`, `security.ts`, `howto.ts`, `terms.ts`, `examples.ts` in that folder — the source `site/docs.html` is written from: the `residue` command, check `C11`, the number of checks, the `meaning` key. Changed.

## File placement

- `packages/core/src/engine/rebuild.ts` — used by: `engine/conformance.ts` only. Kind: source. Role: a read-only check over the store, like the helpers `conformance.ts` already calls. Copies: `packages/core/src/engine/residue.ts`, beside it; its test sits beside it as `rebuild.test.ts`.
- `packages/core/src/loop/policy_model.ts` — used by: the test of `loop/policy.ts` only. Kind: source. Role: a statement of the loop's rules. Copies: `packages/core/src/loop/policy.ts`, beside it. It is not exported from `packages/core/src/index.ts`.
- `docs/THREAT_MODEL.md` — used by: readers; linked from `SECURITY.md`, the guide and the architecture document. Kind: document. Role: a top-level reference page. Copies: `docs/ARCHITECTURE.md`, beside it, upper-case name.

## Data flow

Observing a command:

1. An agent or a person calls `lilcaddie observe` or the `evidence_observe` tool. The input arrives from outside the process and is checked in one place, `parseInput(observeInputSchema, …)` in `observe`: kind, command, optional working directory, a timeout of at most `MAX_GATE_TIMEOUT_MS`. Whether this caller may act on this run is decided in one place, `assertTurn`, after `requireActive`.
2. `observableRun` refuses a command no gate of the phase names. Nothing has been read from git yet.
3. `worktreeState(ctx.root)` is taken. It lists only changed files, so its size is the size of the uncommitted change, not of the repository.
4. `execCommand` runs the command, bounded by the timeout.
5. `movedBetween` compares the state from step 3 with the state now, excusing `writtenPaths(ctx)` (at most `MAX_WRITTEN_PATHS = 500`). Any other difference throws `E_CONCURRENT`, naming at most 10 files, and nothing is stored.
6. Otherwise `freshnessFingerprint` is taken and the record is written in one `ctx.store.write` transaction, which already re-checks that the run is active and still in the same visit to the phase. An edit made after step 5 changes the fingerprint a gate later computes, so the record reads as stale: the binding to the tree is what makes steps 5 and 6 safe without a lock.

Approving a run:

1. A person runs `lilcaddie approve`. Arguments are parsed by the CLI's own argument table.
2. `sayWhatIsApproved` prints as today, then `engine.runResidue(runId)` reads the run's waivers, break-glass rows, `run.repinned` and `invariant.accepted` events and latest gate results. Gate results are read at most `MAX_GATE_RESULTS_READ = 5,000`; the list is cut at 200 entries with the total given.
3. `runResidueLines` turns it into lines, every stored value through `oneLine`, since a waiver's reason is an agent's text.
4. `engine.approveRun` decides whether the caller may approve (`assertHuman`) and records the approval in its own transaction, as today. The residue read is not part of that transaction: it is what the person is shown, not what is approved, and the report rendered afterwards reads the same records again.

Starting and judging a run of a loop with meaning files:

1. The loop file arrives from disk and is checked in one place, `parseLoop`: `meaning` is at most 50 patterns, none absolute, none with a `..` part. The file is already inside the trust digest.
2. `startRun` calls `currentPins`, which calls `hashFiles(ctx.root, loop.meaning)`. More than 500 matched files refuses the start. The hashes go into `runs.pins` in the transaction that starts the run.
3. Every `positionOf` call recomputes the pins and compares. A difference throws `E_DRIFT` naming the file. `repin`, human-only, writes the current pins in one transaction that re-checks the run's status.

Checking conformance:

1. `lilcaddie` runs the conformance checks. The new one reads events once, in sequence order, in pages of 1,000, and keeps per table only the fields it needs for each row id. It must handle 10,000 events within 5 seconds and is bounded by the page size, not by the length of the record.
2. Each stored row is compared field by field with what its events state. A table whose events lack a column is reported "not comparable" with the field's name.

## Decisions

- **D-1** Use OPT-2: `fast-check`, as a development dependency of `@lilcaddie/core`, at the newest version past the seven-day release-age wait (4.11.0 on 2026-12-19). Why: AC-40 asks for the smallest failing case, and shrinking is the part that is easy to get wrong by hand. Reversible: yes, it is used in test files only. A new dependency needs the owner's agreement before T-68 is done.
- **D-2** Basis stays a key in a gate result's evidence, as five shipped gate scripts already do, with the specification's five words for the built-in gates. A report prints `reported` as "reported (the agent's word)" so it is not read as the existing `report`, a tool's own report file. Why: no new field on `GateResult`, no change to stored rows, and gates people have written keep working. Reversible: yes.
- **D-3** `observe` excuses only the files lilcaddie itself wrote. A command that writes a file git does not ignore is refused, and the hint says to ignore that file. Why: `observe` has no list of what the command wrote, and excusing unknown files would reopen the hole; the gate path already gives the same advice. Reversible: yes.
- **D-4** A refused observation throws `E_CONCURRENT`, the code `observe` already uses when the run moved while the command ran, and records no event. Why: it is the same kind of fault, and a refused run is not evidence. Reversible: yes.
- **D-5** Meaning files are a new optional top-level key of the loop file, `meaning`, held in the run's pins. Why: `protect` is per phase, fails a gate that can be retried, and cannot be accepted by a person; holding the files in the pins gives drift, the file's name in the error, and `repin` with no new mechanism. Reversible: no. The loop file is a public format with a strict schema, and a key people write cannot be taken back without breaking their files.
- **D-6** The wider residue is a second function, `runResidue`, in `residue.ts`; `checksResidue` and what a review is answered with do not change. Why: the review-time list has a recorded meaning and a cap of 50 that an earlier run decided, and widening it would change what reviewers are shown. Reversible: yes.
- **D-7** The person sees the residue through `approve` and a new `residue` command, both in `approval.ts`; no MCP tool is added. Why: approval is a person's act at a terminal, and an agent already sees the same records in the report. Reversible: yes while unreleased; a command name becomes hard to remove once people script it.
- **D-8** The rebuild comparison is a conformance check in a new file, and it reports "not comparable" for a table whose events lack a column; it never adds a field to an event to make a table comparable. Why: changing what events carry is the most expensive change here, and is not this feature's to make. Reversible: yes.
- **D-9** The policy's plain model is a source file beside `policy.ts`, not exported from the package. Why: AC-39 needs something for the test to compare with, tests are written in a later phase by a worker who may not touch source, and a model inside the test file would be written by whoever writes the test, which invites copying the code under test. Reversible: yes. The model's rules are written from the policy as `docs/GUIDE.md` describes it, each citing its passage, and not from `policy.ts` (decision of 2026-12-19, after review R-15).
- **D-10** A loop file whose `onFail` goes to a later phase is refused when the loop is read (AC-45). Why: a forward `goto` lets a run complete with a phase whose gates last failed, and conformance does not see it; no shipped or local loop uses one. Reversible: no, it refuses loop files people may have written. Chosen by the owner on 2026-12-19.
- **D-11** Every place a person can approve a run shows its residue first: `lilcaddie approve`, the viewer's approval and the device approval page (AC-16). Why: an approval made without seeing what the run rested on is the hole this feature closes. Reversible: yes. Chosen by the owner on 2026-12-19, over the specification's first non-goal on the viewer.
- **D-12** A basis a gate states outside the five is kept and shown as stated, and its pass is listed in the residue; a result whose gate could not judge (it threw, was not registered or answered malformed) states `not-judged`. Why: lilcaddie cannot vouch for a word it does not know, and calling such a result `files` claimed a reading that never happened (review R-2, R-18). Reversible: yes.
- **D-13** When a run's residue cannot be read, every place a person approves the run refuses and says why: `lilcaddie approve`, the viewer's approval and the device approval page; nothing is approved until the record is repaired. Why: AC-16 shows the residue before an approval is recorded, so a residue that cannot be shown cannot be approved on, and the three places behave alike (the owner's choice, 2026-12-19, decision d_mxuox2n3f4b882). Reversible: yes.
- **D-14** When part of a run's residue cannot be read, a report that lists the residue gives what it can read and a line naming the record that could not be read and what to do; rendering, and so judging, goes on, and the invariant gate's own refusal is what stops the run. Approval still refuses (D-13). Why: refusing in the report froze every judging of the run and hid that refusal (the owner's choice, 2026-12-19, decision d_mxuxprrm8e298c). Reversible: yes.

## Alternatives rejected

- OPT-1, a hand-written generator: rejected because reducing a failing case to its smallest form would be new code needing its own tests, for a job a widely used package does. It becomes the choice if the owner declines D-1; T-67 stands either way.
- OPT-3, `fast-check` with `@fast-check/vitest`: rejected because it adds a second package, at version 0.x, for a shorter spelling of the same test.
- A `basis` field on `GateResult` with a stored column: rejected because it changes the `gate_results` table and every custom gate's contract for what a key in evidence already carries.
- Reusing `protect` for meaning files: rejected for the three reasons under D-5.
- Recording a refused observation as an event: rejected because no criterion asks for it and it would be a new event kind.
- Widening the trust digest and the CI comparison to meaning files: rejected by AC-35, since a project's own `package.json` changes in ordinary work.
