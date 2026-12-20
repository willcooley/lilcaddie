# Honest verdicts — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. One correction to where: the report templates under `packages/harness/flows/*/artifacts/` are generated. `packages/harness/README.md` says never to edit them, and the one line that prints a gate is in `packages/harness/scripts/flows/lib.cjs`; the gate scripts under `flows/shared/gates/` are hand-written (`HAND_WRITTEN` in `scripts/flows/generate.cjs`). The plan changes the script and regenerates. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. The risk that old reports stop reproducing is covered by T-35; the two meanings of "residue" by T-24 and T-25; agent text reaching a terminal by T-33. No conflicts.
- research.md against investigation.md: the recommended option, OPT-2 (`fast-check`), fits: Vitest is the runner in every package, and the version must be one past the seven-day release-age wait (4.11.0 on 2026-12-19). It is a new dependency, so it waits for the owner's agreement and a recorded decision in the architecture phase. If the owner declines, OPT-1 replaces T-68 with no package and T-67 stands. OPT-3 is not planned for. No conflicts.
- Names: the specification's basis words are `observed`, `reported`, `exit-code`, `files`, `approval`; shipped gate scripts already state `report`, `exit-code`, `command`, `files`. The plan keeps a gate's own stated word where it states one and uses the specification's five for the gates built into the engine, so both sets appear in a report. `reported` (the agent's word) beside `report` (a tool's report file) is the confusing pair; the architecture phase settles whether a clearer display word is used, as a recorded decision. "Residue" already names the narrower review-time list; the plan builds the wider one on top of it and gives it its own name in code, `runResidue`.
- plan-audit.md, first visit: F-1 is fixed by T-22 with T-23 (a not-applicable pass now carries `basis: 'reported'` in its evidence, in all sixteen calling scripts); F-2 by naming `instructed` in T-17; F-4 by T-56; F-5 by T-66. F-3 stands until the owner answers on `fast-check`; F-6 is left to the tests phase.
- Unknowns carried forward: (1) whether a command a gate names writes files git does not ignore, which decides what T-3 excuses beyond `writtenPaths`; (2) whether each row of AC-41's tables can be rebuilt from its events, which decides how much of T-62 to T-64 reports "not comparable" under AC-44; (3) how `verifyArtifacts` reproduces an old artifact, which decides the form of T-35; (4) the output of `sayWhatIsApproved`, which T-46 prints after. None blocks a criterion; each is the first thing its unit's worker reads.
- review.md, first visit (owner's choices of 2026-12-19: refuse a forward `goto`, show the residue wherever a person approves, write the policy model from the guide). Every Critical and Important finding that needs code has a task, T-85 to T-140, and each task line names the finding it answers. R-11 (c) and (d) are left: only a loop that names meaning files walks the tree for them, and the map in each judging is what drift and C07 name files from, bounded now everywhere by the 500-file limit of T-117. The owner agreed on 2026-12-19, during the build, to add `packages/shared/src/glob.ts` to U-11 and `packages/viewer/src/web/client.ts` and `packages/viewer/src/web/actions.ts` to U-12 (T-141, T-142, T-146, T-150), and to correct the existing waiver test that held the old cut form (T-143, done in the tests phase). R-22 and R-23 are answered by tests added in this visit (tests.md, "Third visit"). Minor findings: R-24, R-25, R-28 to R-31 are fixed by the tasks that name them; R-26 is left: `notApplicable` stays exported for gates people wrote against `lib/work.mjs`, which may import it.
- review.md, second visit (2026-12-19). Every Important finding that needs code or a document has a task, T-151 to T-183, with T-184 and T-185, each naming the finding; the owner chose on 2026-12-19 that every approval path refuses when the residue cannot be read (decision D-13). R-37, R-40, R-41, R-42, R-49, R-50 and the tests R-35, R-38, R-43, R-47, R-51, R-52 need are answered by tests added in this visit (tests.md, "Fifth visit"), as are R-60, R-69 and R-70. Minor findings: R-55 to R-59, R-61, R-62, R-65 to R-68 are fixed by the tasks that name them, and R-54 by T-182. Left: R-53, because making a gate that threw escalate rather than spend an attempt changes the failure policy, which this feature does not set out to change; R-63, because an index on `event_seq` changes the stored schema, while 10,000 events compare within the tests' time; R-64, because each read is already held to its 5,000-row cap and narrowing it to the waiver part is a separate improvement; R-71, because the rules of this phase forbid renaming a test.
- review.md, third visit (2026-12-19). Every Important finding that needs code or a document has a task, T-186 to T-212, each naming the finding; R-74 and R-75 are answered by tests added in this visit (tests.md, "Seventh visit"), and R-77 by a test of the new decision. Minor findings fixed by the tasks that name them: R-81 to R-92, R-94, R-95. Left: R-93, a helper for two lines whose callers sit in four units; R-96 and R-97, for the reason R-64 was left (each read is held to its cap, and the map in each judging is what drift names files from); R-98's copied fixtures, which sit in four packages that share no test helper, and its redundant tests, which the rules of this phase forbid removing (its bare-number matches, inline run and dynamic import were corrected in this visit).
- review.md, fourth visit (2026-12-19). Every Important finding that needs code or a document has a task, T-213 to T-236, each naming the finding; the owner chose on 2026-12-19 that a report lists a record of the residue it cannot read and goes on (decision D-14, d_mxuxprrm8e298c). R-104, R-107 and R-109 are answered by tests added in this visit (tests.md, "Ninth visit"): R-107 by a test that the viewer's decision prefix is the shared one, since the shared id module imports `node:crypto`, which the web bundle cannot. Minor findings fixed by the tasks that name them: R-110 (its `.lilcaddie/state` part), R-111 to R-114, R-116 to R-118. Left: R-110's matching of a wildcard's first part against skipped folders, which refuses only by equality as each part is written; R-115, because the viewer has no component tests and the dialog's decision is tested in `mayApprove`; R-119, because `tests-repeat.mjs` belongs to no unit of this plan; R-120, because moving or merging tests is not this visit's to do.
- review.md, fifth visit (2026-12-19). Every Important finding that needs code has a task, T-237 to T-259, each naming the finding (T-257 to T-259 were added while building, when R-121 needed a depth on the shared walk and R-123 needed two more files); the owner chose on 2026-12-19 that the review after this visit checks only these fixes and the code they touch (decision d_mxv0uqn69e25bd), and that every read of the files lilcaddie wrote is scoped to the run, adding `records.ts` and `instructions.ts` to U-1 (decision d_mxvaxdb6545a3f). R-125, R-127 and R-130 are answered by tests added in this visit (tests.md, "Eleventh visit"), as are the tests R-121 to R-124, R-128, R-129 and R-138 ask for. R-131 is fixed where this plan's units own the files: the rule and the state folder move to `@lilcaddie/shared` and the loop definition uses them; the older copies in `packages/core/src/work/reservations.ts` and `packages/harness/src/commands.ts` were there before this change, belong to no unit, and are left for a later change. Minor findings fixed by the tasks that name them: R-132 to R-137, R-139, R-140. Left: R-138's code, which needs no change (its test is added); R-141, because renaming or removing a test is not allowed after the tests phase and the names still describe what the tests check; R-142, as decided for R-96.

- review.md, sixth visit (2026-12-20), narrowed by decision d_mxv0uqn69e25bd. The owner chose on 2026-12-20 one more small round for the five Important findings. R-143 and R-144 are answered by tests added in this visit (tests.md, "Thirteenth visit"); R-145, R-146 and R-147 by tests there and by T-260 to T-262. Left, as the owner chose a round for the Important findings only, each for a later change: R-148 (the older copies of the rule, in files no unit owns), R-149 (the two shapes for a gate that could not be judged), R-150 (the documents on a command not run), R-151 (where `STATE_DIR` sits, and its tests in shared), R-152 (the order of the checks in approving), R-153 (`git status` failing before a command), R-154 (test tidying, which tests may not change after the tests phase, and two paragraphs to reflow). The review's follow-ups are not findings and are left for a later change.

## Approach

The six changes share almost no files, so they are cut into ten units by file.
U-1 (observe), U-2 (built-in gate basis), U-3 (shipped gate scripts), U-7
(meaning files), U-8 (rebuild comparison) and U-9 (policy model) depend on
nothing and can be built at the same time. U-4 (residue data) needs the basis
U-2 writes into gate evidence; U-5 (report templates) and U-6 (approval
prompt) need U-4's data and can be built together once it is done. U-10
(documents) comes last because it describes what the others built. The order
inside each unit is: the shared piece first, then each behaviour, then each
refusal.

## Work units

### U-11 Pieces the engine shares

Files: `packages/shared/src/text.ts`, `packages/core/src/engine/waivers.ts`, `packages/core/src/engine/invariants.ts`, `packages/shared/src/glob.ts`
Depends on: none

- [x] T-85 [R-12] Add one function that names the first few items of a list and says how many more there are (`packages/shared/src/text.ts`)
- [x] T-86 [R-12] Export the parse of a waiver use's kept evidence that `latestUse` does (`packages/core/src/engine/waivers.ts`)
- [x] T-87 [R-12] Export the parse of a break-glass row's paths that `coveredGlobs` does, answering nothing for an unreadable row (`packages/core/src/engine/invariants.ts`)
- [x] T-141 [R-14] Export the names of the folders the file walk skips (`packages/shared/src/glob.ts`)
- [x] T-142 [R-12] Export the hash of one file, the rule `hashFiles` applies to each file, and call it from `hashFiles` (`packages/shared/src/glob.ts`)
- [x] T-151 [R-61] Say in the comment on reading cut evidence that only rows cut by an earlier version are not JSON (`packages/core/src/engine/waivers.ts`)
- [x] T-152 [R-62] Name the break-glass row whose paths cannot be read where it covers nothing (`packages/core/src/engine/invariants.ts`)
- [x] T-186 [R-80] Export the expansions of a pattern's brace groups, and the test of whether text is glob syntax, from the glob code (`packages/shared/src/glob.ts`)
- [x] T-187 [R-94] Say why ignoring the error is safe where a break-glass row's paths cannot be read (`packages/core/src/engine/invariants.ts`)
- [x] T-188 [R-94] Say why ignoring the error is safe where cut evidence is not JSON (`packages/core/src/engine/waivers.ts`)
- [x] T-237 [R-131] Export one rule for a path that reaches outside the repository (a leading `/` or `\`, a drive letter, a `..` part) and one constant for the state folder `.lilcaddie/state`, which `walkFiles` uses (`packages/shared/src/glob.ts`)
- [x] T-238 [R-126] Let `namedFew` take the count of all the items, so a caller that holds only some can say how many more there are (`packages/shared/src/text.ts`)
- [x] T-257 [R-121] Let `walkFiles` take a depth, the number of folder levels below its start it may enter (`packages/shared/src/glob.ts`)
- [x] T-260 [R-145] Give nothing for an empty list in `namedFew`, whatever the total (`packages/shared/src/text.ts`)
- [x] T-239 [R-134] Word the note on break-glass records that cannot be read by their count (`packages/core/src/engine/invariants.ts`)

### U-1 Observed commands hold the tree still

Files: `packages/core/src/engine/observe.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/waivers.test.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/instructions.ts`
Depends on: U-11

- [x] T-1 [AC-2] Move the tree comparison `movedWhileJudged` from `advance.ts` to `observe.ts`, exported as `movedBetween`, with its one caller `advanceRun` importing it (`packages/core/src/engine/observe.ts`, `packages/core/src/engine/advance.ts`)
- [x] T-2 [AC-1] In `observe`, call `worktreeState(ctx.root)` before `execCommand` (`packages/core/src/engine/observe.ts`)
- [x] T-3 [AC-2] After the command, call `movedBetween` with the state from T-2, excusing only `writtenPaths(ctx)` (`packages/core/src/engine/observe.ts`)
- [x] T-4 [AC-2] Throw a `LilCaddieError` with code `E_CONCURRENT` saying the work changed while the command ran when `movedBetween` returns any file (`packages/core/src/engine/observe.ts`)
- [x] T-5 [AC-3] Throw before `ctx.store.write`, so that no `evidence.added` event or `evidence` row is made (`packages/core/src/engine/observe.ts`)
- [x] T-6 [AC-4] Name at most 10 changed files in the message, from a new constant `MAX_OBSERVE_MOVED_NAMED` (`packages/core/src/engine/observe.ts`)
- [x] T-7 [AC-5] Give the error a hint saying to stop editing, then observe the command again (`packages/core/src/engine/observe.ts`)
- [x] T-8 [AC-1] Record as today, bound to `freshnessFingerprint(ctx)`, when `movedBetween` returns no file or `worktreeState` returns `null` (`packages/core/src/engine/observe.ts`)
- [x] T-9 [AC-6] Keep the `observableRun` refusal ahead of the first tree read, so a command no gate names costs no git call (`packages/core/src/engine/observe.ts`)
- [x] T-88 [R-1] Keep a gate's `basis` in both cut forms of stored evidence, the cut text and the cut waiver record (`packages/core/src/engine/advance.ts`)
- [x] T-89 [R-7] Take the freshness fingerprint before the command runs and record that one (`packages/core/src/engine/observe.ts`)
- [x] T-90 [R-7] Refuse with `E_CONCURRENT` when the fingerprint after the command differs from the one taken before it (`packages/core/src/engine/observe.ts`)
- [x] T-91 [R-8] Refuse with `E_CONCURRENT` when the tree's state was read before the command and cannot be read after it (`packages/core/src/engine/observe.ts`)
- [x] T-92 [R-12] [R-31] Name the moved files with the shared naming function, each name through `oneLine` (`packages/core/src/engine/observe.ts`)
- [x] T-143 [R-1] In the tests phase, add `basis` to the cut waiver evidence the existing test expects, which T-88 now stores (`packages/core/src/engine/waivers.test.ts`)
- [x] T-153 [R-36] Record in `gates.evaluated` the meaning pins already computed for the run, reading no files inside the write (`packages/core/src/engine/advance.ts`)
- [x] T-154 [R-58] Keep a cut basis longer than its limit as an unknown word, cut to the limit, so it stays in the residue (`packages/core/src/engine/advance.ts`)
- [x] T-155 [R-38] Name what changed when the fingerprint moved while an observed command ran, excusing the files lilcaddie wrote (`packages/core/src/engine/observe.ts`)
- [x] T-189 [R-72] Record the freshness fingerprint taken after an observed command, once nothing else moved (`packages/core/src/engine/observe.ts`)
- [x] T-190 [R-90] Refuse an observation when the fingerprint of the work cannot be taken after the command (`packages/core/src/engine/observe.ts`)
- [x] T-213 [R-101] Refuse an observation whose fingerprint cannot be taken after the command with a hint naming that cause and what a person can do (`packages/core/src/engine/observe.ts`)
- [x] T-214 [R-112] Say why a pass is recorded where git cannot say what moved while the gates ran (`packages/core/src/engine/advance.ts`)
- [x] T-240 [R-122] Refuse an observation before running its command when the fingerprint of the tree cannot be taken, saying it could not be taken before the command (`packages/core/src/engine/observe.ts`)
- [x] T-241 [R-123] Read only the files written for this run when taking the fingerprint, so the hint about too many files is true (`packages/core/src/engine/observe.ts`)
- [x] T-258 [R-123] Pass the run's id wherever the files lilcaddie wrote are read for a fingerprint, an approval's tree or a reviewer's diff (`packages/core/src/engine/advance.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/instructions.ts`)
- [x] T-261 [R-146] Give the refusal when the fingerprint cannot be taken after the command a hint that names only what can cause it (`packages/core/src/engine/observe.ts`)
- [x] T-242 [R-126] Build the list of moved files with `namedFew` (`packages/core/src/engine/observe.ts`)

### U-2 Built-in gates state their basis

Files: `packages/core/src/loop/gates.ts`
Depends on: none

- [x] T-10 [AC-11] Add `GATE_BASES`, an `as const` tuple of `observed`, `reported`, `exit-code`, `files`, `approval`, with its union type `GateBasis` (`packages/core/src/loop/gates.ts`)
- [x] T-11 [AC-20] Append to the command gate's pass message a sentence saying it was judged by exit code only (`packages/core/src/loop/gates.ts`)
- [x] T-12 [AC-11] Put `basis: 'exit-code'` in the command gate's evidence (`packages/core/src/loop/gates.ts`)
- [x] T-13 [AC-11] Put `basis: 'reported'` in the evidence gate's evidence where it counts agent-recorded records (`packages/core/src/loop/gates.ts`)
- [x] T-14 [AC-11] Put `basis: 'observed'` in the evidence of `observedEvidenceGate` (`packages/core/src/loop/gates.ts`)
- [x] T-15 [AC-11] Put `basis: 'reported'` in the output gate's evidence (`packages/core/src/loop/gates.ts`)
- [x] T-16 [AC-11] Put `basis: 'approval'` in the approval gate's evidence (`packages/core/src/loop/gates.ts`)
- [x] T-17 [AC-11] Put `basis: 'files'` in the evidence of the file, grep, unchanged, scope, artifact, instructed gates (`packages/core/src/loop/gates.ts`)
- [x] T-93 [R-18] Give a built-in gate that throws or cannot judge, an unregistered custom gate and a malformed custom result the basis `not-judged` (`packages/core/src/loop/gates.ts`)
- [x] T-156 [R-39] Export the basis each built-in gate type takes, and the word `not-judged`, defined once (`packages/core/src/loop/gates.ts`)
- [x] T-191 [R-83] State `not-judged` for a custom gate that says it did not evaluate (`packages/core/src/loop/gates.ts`)
- [x] T-192 [R-84] Keep a stated basis where evidence too large to record is replaced (`packages/core/src/loop/gates.ts`)
- [x] T-243 [R-140] Merge `notJudged` into `withBasis` (`packages/core/src/loop/gates.ts`)

### U-3 Shipped gate scripts state their basis

Files: `packages/harness/flows/shared/gates/mutation-score.mjs`, `packages/harness/flows/shared/gates/lib/work.mjs`, `packages/harness/flows/shared/gates/citations-resolve.mjs`, `packages/harness/flows/shared/gates/criteria-verifiable.mjs`, `packages/harness/flows/shared/gates/detector.mjs`, `packages/harness/flows/shared/gates/doc-complete.mjs`, `packages/harness/flows/shared/gates/findings-answered.mjs`, `packages/harness/flows/shared/gates/ids-traced.mjs`, `packages/harness/flows/shared/gates/output-equals.mjs`, `packages/harness/flows/shared/gates/pr-ready.mjs`, `packages/harness/flows/shared/gates/pr-synced.mjs`, `packages/harness/flows/shared/gates/pr-threads.mjs`, `packages/harness/flows/shared/gates/security-scan.mjs`, `packages/harness/flows/shared/gates/spec-clarified.mjs`, `packages/harness/flows/shared/gates/spec-compliance.mjs`, `packages/harness/flows/shared/gates/tasks-done.mjs`, `packages/harness/flows/shared/gates/tests-run.mjs`, `packages/harness/flows/shared/gates/units-isolated.mjs`, `packages/harness/flows/shared/gates/output-equals.mjs`, `packages/harness/flows/shared/gates/accessibility-check.mjs`, `packages/harness/flows/shared/gates/visual-check.mjs`
Depends on: none

- [x] T-18 [AC-21] With no `options.command`, end the mutation-score pass message with "as the agent reported it: lilcaddie did not measure it" (`packages/harness/flows/shared/gates/mutation-score.mjs`)
- [x] T-19 [AC-22] With `options.command` set, say in the pass message that the command exited 0 while the score itself is as the agent reported it (`packages/harness/flows/shared/gates/mutation-score.mjs`)
- [x] T-20 [AC-23] Put `basis: 'reported'` in the evidence of every mutation-score result, pass or fail (`packages/harness/flows/shared/gates/mutation-score.mjs`)
- [x] T-21 [AC-24] Extend the `onlyIf` sentence `notApplicable` returns to say the output's value is as the agent set it, basis `reported`; it still returns a string, so its callers do not change (`packages/harness/flows/shared/gates/lib/work.mjs`)
- [x] T-22 [AC-24] [AC-11] Add `notApplicableOutcome(context, gate)`, returning `null` or the whole passing outcome built from `notApplicable`, with `evidence: {basis: 'reported', output, value}` only where an `onlyIf` output decided it (`packages/harness/flows/shared/gates/lib/work.mjs`)
- [x] T-23 [AC-24] [AC-11] In each of the sixteen gate scripts that call `notApplicable`, return `notApplicableOutcome(context, gate)` in place of `{pass: true, message: skip}`, so the pass carries its basis into the report and the residue (the sixteen scripts this unit owns besides `mutation-score.mjs`)
- [x] T-94 [R-3] State `basis: 'reported'` with the output's name on every result of the output comparison (`packages/harness/flows/shared/gates/output-equals.mjs`)
- [x] T-95 [R-4] Pass where the agent set `has_ui` to false with `basis: 'reported'`, naming the output and its value (`packages/harness/flows/shared/gates/accessibility-check.mjs`)
- [x] T-96 [R-4] Pass where the agent set `has_ui` to false with `basis: 'reported'`, naming the output and its value (`packages/harness/flows/shared/gates/visual-check.mjs`)
- [x] T-97 [R-2] State `reported` where the accessibility result rests on the agent's word, and `exit-code` where it rests on a command (`packages/harness/flows/shared/gates/accessibility-check.mjs`)
- [x] T-98 [R-2] State `exit-code` where the visual result rests on a command (`packages/harness/flows/shared/gates/visual-check.mjs`)
- [x] T-99 [R-17] State `reported` with the output's name on a skip decided by an output being set, and `not-judged` on the pass before approval (`packages/harness/flows/shared/gates/lib/work.mjs`)
- [x] T-157 [R-51] Name the output, its value and the basis `reported` when a gate is skipped on a return visit (`packages/harness/flows/shared/gates/lib/work.mjs`)
- [x] T-158 [R-68] Say in the comment on `notApplicable` that it is kept for gates people wrote against this file (`packages/harness/flows/shared/gates/lib/work.mjs`)
- [x] T-159 [R-52] State `reported` when the screenshots were not taken by a command (`packages/harness/flows/shared/gates/visual-check.mjs`)
- [x] T-193 [R-81] State `report` where visual-check read a test report (`packages/harness/flows/shared/gates/visual-check.mjs`)
- [x] T-194 [R-82] Leave the basis clause out of the return-visit message where the suite is run (`packages/harness/flows/shared/gates/tests-run.mjs`)
- [x] T-195 [R-85] State `reported` where the security scan runs no tool (`packages/harness/flows/shared/gates/security-scan.mjs`)
- [x] T-244 [R-128] State the basis `exit-code` in the evidence of `security-scan` where a scanner ran, on pass and on failure (`packages/harness/flows/shared/gates/security-scan.mjs`)
- [x] T-245 [R-139] Cut the value shown in a return-visit message, keeping it whole in the evidence (`packages/harness/flows/shared/gates/lib/work.mjs`)
- [x] T-262 [R-147] Mark a value cut in a return-visit or `onlyIf` message (`packages/harness/flows/shared/gates/lib/work.mjs`)

### U-4 The run's residue as data

Files: `packages/core/src/engine/residue.ts`, `packages/core/src/engine/run_artifacts.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`
Depends on: U-2, U-11

- [x] T-24 [AC-7] Add `runResidue(conn, runId)` returning the run's waivers from the `waivers` table, each with scope, reason, who recorded it, its state (`packages/core/src/engine/residue.ts`)
- [x] T-25 [AC-7] Mark each waiver entry as used by a judging or not, by calling the existing `waiversUsed` (`packages/core/src/engine/residue.ts`)
- [x] T-26 [AC-8] Add to `runResidue` every `break_glass` row of the run, with reason, paths, expiry (`packages/core/src/engine/residue.ts`)
- [x] T-27 [AC-9] Add to `runResidue` every `run.repinned` event of the run, with `by` plus the event's time (`packages/core/src/engine/residue.ts`)
- [x] T-28 [AC-10] Add to `runResidue` every `invariant.accepted` event of the run, with its paths (`packages/core/src/engine/residue.ts`)
- [x] T-29 [AC-11] Add to `runResidue` each latest gate result whose evidence states `reported` or `exit-code`, reading `basis` from `gate_results.evidence` (`packages/core/src/engine/residue.ts`)
- [x] T-30 [AC-12] Add to `runResidue` each latest gate result with `enforced` false (`packages/core/src/engine/residue.ts`)
- [x] T-31 [AC-14] Order every entry by its event sequence number, so the same records give the same list (`packages/core/src/engine/residue.ts`)
- [x] T-32 [AC-15] Cut the list at a new constant `MAX_RUN_RESIDUE_ENTRIES = 200`, returning the total beside it (`packages/core/src/engine/residue.ts`)
- [x] T-33 [AC-19] Add `runResidueLines(residue)`, passing every stored value through `oneLine` as `residueLines` does (`packages/core/src/engine/residue.ts`)
- [x] T-34 [AC-17] Have `runResidueLines` return one line for an empty residue: the run rested on no exceptions, with no reported or exit-code-only passes (`packages/core/src/engine/residue.ts`)
- [x] T-35 [AC-14] Add `exceptions` to `artifactData` from `runResidue`, in a form that leaves an artifact recorded before this change reproducing (`packages/core/src/engine/run_artifacts.ts`)
- [x] T-36 [AC-11] Add `basis` to each gate in `artifactData`'s `phases`, `files` where the evidence states none (`packages/core/src/engine/run_artifacts.ts`)
- [x] T-37 [AC-13] Add `exceptions.none`, true when the run has no waiver, break-glass, repin or accepted change (`packages/core/src/engine/run_artifacts.ts`)
- [x] T-38 [AC-19] Add `Engine.runResidue(runId?)`, resolving the run with `resolveRun` (`packages/core/src/engine/engine.ts`)
- [x] T-39 [AC-19] Export `runResidue`, `runResidueLines` with their types from the package (`packages/core/src/index.ts`)
- [x] T-100 [R-1] Read a gate's basis from both cut forms of stored evidence (`packages/core/src/engine/residue.ts`)
- [x] T-101 [R-2] Keep a stated basis outside the five as stated, and list a pass that rests on `reported`, `exit-code` or any word outside the five, `report`, `command` and `not-judged` among them, with `basisShown` taking any stated word (`packages/core/src/engine/residue.ts`)
- [x] T-102 [R-10] Take an unstated basis from the gate type for built-in gates, `files` only for custom gates (`packages/core/src/engine/residue.ts`)
- [x] T-103 [R-9] List every waiver `waiversInForce` counts for the run, with the waivers a judging used (`packages/core/src/engine/residue.ts`)
- [x] T-104 [R-12] Read waiver uses and break-glass paths with the parses `waivers.ts` and `invariants.ts` export (`packages/core/src/engine/residue.ts`)
- [x] T-105 [R-30] Say "at least" in the total where a read stopped at its cap, and pass the used waiver ids with `inArray`, capped (`packages/core/src/engine/residue.ts`)
- [x] T-106 [R-28] Attach the detached documentation comment to `runResidue` (`packages/core/src/engine/residue.ts`)
- [x] T-144 [R-25] Define once the sentence that says a run's residue could not be read, with the reason (`packages/core/src/engine/residue.ts`)
- [x] T-160 [R-39] Take the built-in basis and `not-judged` from `gates.ts` (`packages/core/src/engine/residue.ts`)
- [x] T-161 [R-43] Refuse a stored payload that will not parse with `E_STORE` and a hint (`packages/core/src/engine/residue.ts`)
- [x] T-162 [R-48] [R-47] Define once the residue as shown where a person approves: its lines, its total and whether it could be read (`packages/core/src/engine/residue.ts`)
- [x] T-184 [R-47] Refuse to approve a run whose residue cannot be read, with `E_STORE` and its hint, recording nothing, for every caller, after the check that a person is acting (`assertHuman`) (`packages/core/src/engine/engine.ts`)
- [x] T-196 [R-79] Give the residue as a page is sent it: its entries, total and whether it could be read (`packages/core/src/engine/residue.ts`)
- [x] T-197 [R-95] Take the bases the residue leaves out from `GATE_BASES` (`packages/core/src/engine/residue.ts`)
- [x] T-198 [R-91] Say in the comment that waivers in force are read as they stand now (`packages/core/src/engine/residue.ts`)
- [x] T-215 [R-99] List a record of the residue that cannot be read as a line saying so in the report's exceptions, in place of refusing (`packages/core/src/engine/residue.ts`)
- [x] T-216 [R-106] Give the residue a page is sent as its entries and whether it could be read, without `total`, as the one shape approval reads (`packages/core/src/engine/residue.ts`)
- [x] T-246 [R-124] Build `residueSent` from `runResidueShown`, removing `ResidueForApproval` and `residueForApproval` (`packages/core/src/engine/residue.ts`)

### U-5 Reports print the residue

Files: `packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/bug/artifacts/bug-report.md`, `packages/harness/flows/feature/artifacts/feature-report.md`, `packages/harness/flows/incident/artifacts/incident-report.md`, `packages/harness/flows/migration/artifacts/migration-report.md`, `packages/harness/flows/perf/artifacts/perf-report.md`, `packages/harness/flows/product-idea/artifacts/product-idea-report.md`, `packages/harness/flows/security/artifacts/security-report.md`, `packages/harness/flows/spike/artifacts/spike-report.md`, `packages/harness/flows/teach/artifacts/teach-report.md`, `packages/harness/flows/tech-debt/artifacts/tech-debt-report.md`, `packages/harness/flows/testing/artifacts/testing-report.md`, `packages/harness/flows/tune/artifacts/tune-report.md`
Depends on: U-4

- [x] T-40 [AC-11] Print each gate's basis in the shared gate line of the report layout, `reported` shown as "reported (the agent's word)" (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-41 [AC-12] Print "not enforced" on a gate line whose `enforced` is false (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-42 [AC-7] [AC-8] [AC-9] [AC-10] Add an "Exceptions" section to the shared report layout, one line per entry of `exceptions` (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-43 [AC-13] Print "None" under "Exceptions" when `exceptions.none` is true (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-44 [AC-15] Print one closing line with the count of entries past the first 200 (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-45 [AC-7] Write the twelve report templates again with `pnpm --filter @lilcaddie/harness flows:generate`; none is edited by hand (the twelve `*-report.md` files this unit owns)
- [x] T-163 [R-55] Print "at least" where the residue's read stopped at its cap (`packages/harness/scripts/flows/lib.cjs`)

### U-6 Approval shows the residue

Files: `apps/cli/src/commands/approval.ts`
Depends on: U-4

- [x] T-46 [AC-16] In the `approve` command's run path, print `runResidueLines(engine.runResidue(runId))` after `sayWhatIsApproved`, before `engine.approveRun` (`apps/cli/src/commands/approval.ts`)
- [x] T-47 [AC-17] Print the one empty-residue line from `runResidueLines` when the run has none (`apps/cli/src/commands/approval.ts`)
- [x] T-48 [AC-18] Leave `engine.approveRun` as the only call that records an approval, so its `assertHuman` refusal stands (`apps/cli/src/commands/approval.ts`)
- [x] T-49 [AC-19] Add a `residue` command to `APPROVAL_COMMANDS`, usage `lilcaddie residue [<run-id>]`, printing the same lines without approving (`apps/cli/src/commands/approval.ts`)
- [x] T-107 [R-25] Say that the residue could not be read where its records are unreadable, then go on to the approval, which still refuses an agent (`apps/cli/src/commands/approval.ts`)
- [x] T-108 [R-33] Name meaning files in the `repin` summary (`apps/cli/src/commands/approval.ts`)
- [x] T-145 [R-25] Say an unreadable residue with the sentence `residue.ts` defines (`apps/cli/src/commands/approval.ts`)
- [x] T-164 [R-47] Refuse a person's approval when the residue cannot be read, saying why and recording nothing (`apps/cli/src/commands/approval.ts`)
- [x] T-199 [R-88] Pass over only the refusal already shown when the residue could not be read (`apps/cli/src/commands/approval.ts`)
- [x] T-200 [R-89] Say an unreadable residue in `lilcaddie residue` as `approve` says it (`apps/cli/src/commands/approval.ts`)
- [x] T-217 [R-116] Say that `lilcaddie residue` lists each pass on a basis other than files, observed or approval (`apps/cli/src/commands/approval.ts`)

### U-12 The residue where a person approves

Files: `packages/viewer/src/api.ts`, `packages/viewer/src/snapshot.ts`, `packages/viewer/src/web/acting.tsx`, `packages/core/src/device/server.ts`, `packages/core/src/device/page.ts`, `packages/viewer/src/web/client.ts`, `packages/viewer/src/web/actions.ts`
Depends on: U-4

- [x] T-109 [AC-16] [R-16] Serve a run's residue as `residue: {entries, total}` in a run's detail, the lines `lilcaddie residue` prints (`packages/viewer/src/api.ts`, `packages/viewer/src/snapshot.ts`)
- [x] T-150 [AC-16] [R-16] Say whether an approve action's target is a run or a decision (`packages/viewer/src/web/actions.ts`)
- [x] T-110 [AC-16] [R-16] List the residue in the viewer's approval before its approve button (`packages/viewer/src/web/acting.tsx`)
- [x] T-111 [AC-16] [R-16] Send the run's residue with what the device approval page shows (`packages/core/src/device/server.ts`)
- [x] T-112 [AC-16] [R-16] List the residue on the device approval page before it asks for the passkey (`packages/core/src/device/page.ts`)
- [x] T-146 [AC-16] [R-16] Export the read of one run's detail that `useWatched` does, and call it there (`packages/viewer/src/web/client.ts`)
- [x] T-147 [R-25] Serve an unreadable residue as the sentence `residue.ts` defines, so a run's detail still loads (`packages/viewer/src/snapshot.ts`)
- [x] T-148 [R-25] Send an unreadable residue as the sentence `residue.ts` defines, so the device page refuses to approve and says why (`packages/core/src/device/server.ts`)
- [x] T-165 [R-48] [R-47] Serve the residue as `residue.ts` shapes it, with whether it could be read (`packages/viewer/src/snapshot.ts`)
- [x] T-166 [R-48] Declare the served residue's shape once, with whether it could be read (`packages/viewer/src/api.ts`)
- [x] T-185 [R-49] Export the read of a run's residue for approval, with its time limit, refusing when the limit passes (`packages/viewer/src/web/client.ts`)
- [x] T-167 [R-47] Keep Approve disabled and say why when the residue could not be read (`packages/viewer/src/web/acting.tsx`)
- [x] T-168 [R-48] Send the residue as `residue.ts` shapes it (`packages/core/src/device/server.ts`)
- [x] T-169 [R-66] Say in the comment that the id prefix decides only whether to read a residue, and that the server checks the whole id (`packages/viewer/src/web/actions.ts`)
- [x] T-201 [R-77] Decide in one exported function whether the dialog may approve, from the action and the residue read (`packages/viewer/src/web/actions.ts`)
- [x] T-202 [R-77] [R-87] Use that decision for Approve, and stop the reading spinner when the read fails (`packages/viewer/src/web/acting.tsx`)
- [x] T-203 [R-78] Abort the residue read when its limit passes or the dialog closes (`packages/viewer/src/web/client.ts`)
- [x] T-204 [R-79] Serve the residue as `residue.ts` gives it to a page (`packages/viewer/src/snapshot.ts`)
- [x] T-205 [R-79] Send the residue as `residue.ts` gives it to a page (`packages/core/src/device/server.ts`)
- [x] T-206 [R-86] Offer approval only where the residue says it could be read (`packages/core/src/device/page.ts`)
- [x] T-218 [R-106] Send the device page the residue without `total` (`packages/core/src/device/server.ts`)
- [x] T-219 [R-106] Serve and parse the residue without `total` (`packages/viewer/src/api.ts`)
- [x] T-220 [R-108] Keep `readRunDetail` private to its file (`packages/viewer/src/web/client.ts`)
- [x] T-221 [R-114] Abort the residue read on the limit or the caller's signal with one controller of its own (`packages/viewer/src/web/client.ts`)
- [x] T-247 [R-133] Let the device page's residue box take keyboard focus (`packages/core/src/device/page.ts`)

### U-7 Meaning files

Files: `packages/core/src/loop/definition.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/runs.ts`
Depends on: U-11

- [x] T-50 [AC-30] Add an optional top-level `meaning` key to `loopSchema`, an array of `globSchema` defaulting to empty (`packages/core/src/loop/definition.ts`)
- [x] T-51 [AC-31] Limit `meaning` to 50 patterns, the refusal naming the limit (`packages/core/src/loop/definition.ts`)
- [x] T-52 [AC-32] Refuse a `meaning` pattern that is absolute or holds a `..` part (`packages/core/src/loop/definition.ts`)
- [x] T-53 [AC-25] Add an optional `meaning` field to `pinsSchema`: a record of path to content hash (`packages/core/src/engine/context.ts`)
- [x] T-54 [AC-25] Have `currentPins` fill `meaning` by calling the existing `hashFiles(ctx.root, loop.meaning)`, `null` when the loop names none (`packages/core/src/engine/context.ts`)
- [x] T-55 [AC-27] Record each literal path that matches no file with the value `absent`, so its later appearance differs (`packages/core/src/engine/context.ts`)
- [x] T-56 [AC-26] Have `pinDrift` compare `meaning` file by file over the union of recorded with current paths, treating a recorded value of `undefined` as no drift for runs started before this change (`packages/core/src/engine/context.ts`)
- [x] T-57 [AC-34] Name each changed meaning file in the sentence `pinDrift` returns, at most 10 (`packages/core/src/engine/context.ts`)
- [x] T-58 [AC-35] Keep meaning files in `runs.pins` only: nothing is added to `DEFINITION_PATHS` or the trust digest (`packages/core/src/engine/context.ts`)
- [x] T-59 [AC-33] In `startRun`, refuse with the count beside the limit when `loop.meaning` matches more than 500 files (`packages/core/src/engine/runs.ts`)
- [x] T-60 [AC-28] Confirm `repin` records the meaning hashes through its existing `currentPins` call, with `from` beside `to` in `run.repinned` carrying them (`packages/core/src/engine/runs.ts`)
- [x] T-61 [AC-29] Keep `assertHuman` as the first statement of `repin` (`packages/core/src/engine/runs.ts`)
- [x] T-113 [AC-45] [R-5] Refuse a loop whose `onFail` would send a run to a later phase, naming both phases (`packages/core/src/loop/definition.ts`)
- [x] T-114 [R-14] Refuse a meaning pattern under a folder the file walk skips (`packages/core/src/loop/definition.ts`)
- [x] T-115 [R-24] Refuse `..` in any alternative of a brace group in a meaning pattern (`packages/core/src/loop/definition.ts`)
- [x] T-116 [R-14] Hash a meaning pattern with no wildcard by reading that one file inside the repository (`packages/core/src/engine/context.ts`)
- [x] T-117 [R-11] Count the matched meaning files before hashing any, and refuse past 500 where the pins are taken, so `repin` and a run in progress are held too (`packages/core/src/engine/context.ts`)
- [x] T-118 [R-12] [R-31] Name drifted meaning files with the shared naming function, each name through `oneLine` (`packages/core/src/engine/context.ts`)
- [x] T-119 [R-28] State the fact in the comment that tells history (`packages/core/src/engine/context.ts`)
- [x] T-120 [R-14] Refuse at start a meaning pattern with no wildcard that names a folder (`packages/core/src/engine/runs.ts`)
- [x] T-149 [R-12] Hash a meaning file with the one-file hash `glob.ts` exports (`packages/core/src/engine/context.ts`)
- [x] T-170 [R-35] Report a meaning list past its limit, or a meaning file that cannot be read, as drift rather than failing the run's status (`packages/core/src/engine/context.ts`)
- [x] T-171 [R-56] Refuse a meaning pattern any of whose brace expansions has a `..` part (`packages/core/src/loop/definition.ts`)
- [x] T-172 [R-57] Refuse a meaning wildcard under `.lilcaddie` (`packages/core/src/loop/definition.ts`)
- [x] T-173 [R-59] Refuse to repin a meaning pattern that names a folder (`packages/core/src/engine/runs.ts`)
- [x] T-207 [R-73] Report a meaning file reached through a link out of the repository during a run as drift (`packages/core/src/engine/context.ts`)
- [x] T-208 [R-80] Refuse a `..` in any expansion as the glob code expands it, and take glob syntax from it (`packages/core/src/loop/definition.ts`)
- [x] T-222 [R-100] Walk only the folders a wildcard meaning pattern can match, from its literal start (`packages/core/src/engine/context.ts`)
- [x] T-223 [R-102] Give a repin refused for unreadable meaning files the hint to put them back or abort (`packages/core/src/engine/context.ts`)
- [x] T-224 [R-113] Tell an unreadable meaning file apart by a tagged value, and begin the drift reason in lower case after its colon (`packages/core/src/engine/context.ts`)
- [x] T-225 [R-110] Refuse a meaning pattern that names a file under `.lilcaddie/state` (`packages/core/src/loop/definition.ts`)
- [x] T-248 [R-121] Walk a wildcard meaning pattern with no `**` only as deep as it has parts (`packages/core/src/engine/context.ts`)
- [x] T-249 [R-129] Refuse a meaning pattern any of whose brace expansions is absolute, with the shared rule of T-237 (`packages/core/src/loop/definition.ts`)
- [x] T-250 [R-131] Use the shared state-folder constant of T-237 in place of the parts written here (`packages/core/src/loop/definition.ts`)
- [x] T-251 [R-126] Build the list of meaning files with `namedFew` (`packages/core/src/engine/context.ts`)
- [x] T-252 [R-135] Give both hints where a meaning file cannot be read and other drift happened too (`packages/core/src/engine/context.ts`)
- [x] T-253 [R-137] Name in `currentPins`'s comment the start folder that cannot be read (`packages/core/src/engine/context.ts`)

### U-8 Rows rebuilt from events

Files: `packages/core/src/engine/rebuild.ts`, `packages/core/src/engine/conformance.ts`
Depends on: U-11

- [x] T-62 [AC-41] Add `rebuildRows(db, table)`: for evidence, outputs, approvals, waivers, gate results, break-glass, the fields each row should hold as its events state them (`packages/core/src/engine/rebuild.ts`)
- [x] T-63 [AC-42] Add `rowDifferences(db, table)`, returning the row id with the names of the fields that differ (`packages/core/src/engine/rebuild.ts`)
- [x] T-64 [AC-44] Return "not comparable", naming the field, for a table whose events do not carry one of its columns (`packages/core/src/engine/rebuild.ts`)
- [x] T-65 [AC-42] Add a conformance check after `projectionsMatch` that calls `rowDifferences` for each table, reporting table, row id, fields (`packages/core/src/engine/conformance.ts`)
- [x] T-66 [AC-43] Read events once, in sequence order, in pages of 1,000, for all six tables, so 10,000 events are compared within 5 seconds (`packages/core/src/engine/rebuild.ts`)
- [x] T-121 [R-6] Report each rebuilt row with no stored row as a difference, naming its event (`packages/core/src/engine/rebuild.ts`)
- [x] T-122 [R-13] Stop exporting `rebuildRows` and `RebuiltRow` (`packages/core/src/engine/rebuild.ts`)
- [x] T-123 [R-29] Refuse an unreadable stored key with `E_STORE` and a hint (`packages/core/src/engine/rebuild.ts`)
- [x] T-124 [R-12] Name differing rows with the shared naming function (`packages/core/src/engine/conformance.ts`)
- [x] T-174 [R-43] Refuse a stored payload that will not parse with `E_STORE` and a hint (`packages/core/src/engine/rebuild.ts`)
- [x] T-175 [R-68] Stop exporting `TableComparison` (`packages/core/src/engine/rebuild.ts`)
- [x] T-226 [R-111] Give the count of rows not shown in the detail of C10 and C11 (`packages/core/src/engine/conformance.ts`)
- [x] T-254 [R-126] Build `named` on `namedFew` (`packages/core/src/engine/conformance.ts`)

### U-9 A plain model of the loop policy

Files: `packages/core/src/loop/policy_model.ts`, `packages/core/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`
Depends on: none

- [x] T-67 [AC-39] Write the loop policy as an ordered table of rules, each a condition with its action, in a new module the generated-case test compares `decideAfterGates` with; it shares no code with `policy.ts` beyond the types `GateDecisionInput`, `GateDecision` (`packages/core/src/loop/policy_model.ts`)
- [x] T-68 [AC-39] [AC-40] After the owner agrees, add `fast-check` (OPT-2) to the catalog at a version past the release-age wait, as a development dependency of `@lilcaddie/core` (`pnpm-workspace.yaml`, `packages/core/package.json`, `pnpm-lock.yaml`)
- [x] T-125 [R-15] Write the rule table again from the policy as `docs/GUIDE.md` describes it, each rule citing its passage, and list what the guide leaves unsaid (`packages/core/src/loop/policy_model.ts`)

### U-10 The threat-model page

Files: `docs/THREAT_MODEL.md`, `SECURITY.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `site/docs.html`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/howto.ts`, `packages/viewer/src/docs/sections/terms.ts`, `packages/viewer/src/docs/sections/examples.ts`, `site/index.html`, `packages/core/src/engine/README.md`, `packages/core/src/loop/README.md`, `apps/cli/src/commands/README.md`
Depends on: U-1, U-2, U-3, U-6, U-7, U-8, U-12

- [x] T-69 [AC-36] Write the page with the headings "What a passed run guarantees", "What is trusted", "Known holes" (`docs/THREAT_MODEL.md`)
- [x] T-70 [AC-38] Give every entry under "Known holes" a status of "open" or "closed", the holes this feature closes marked closed (`docs/THREAT_MODEL.md`)
- [x] T-71 [AC-37] Link to the page from "What lilcaddie defends, and what it does not" (`SECURITY.md`)
- [x] T-72 [AC-37] Link to the page from "Security at a glance" (`docs/GUIDE.md`)
- [x] T-73 [AC-37] Link to the page from the section on measures against passing a gate without the work (`docs/ARCHITECTURE.md`)
- [x] T-74 [AC-36] Add the page to the index of documents (`docs/README.md`)
- [x] T-75 [AC-11] Add the basis words the engine's gates now state to the table under "What a gate proves" (`docs/GUIDE.md`)
- [x] T-76 [AC-19] Add `lilcaddie residue` to the command reference (`docs/GUIDE.md`)
- [x] T-77 [AC-25] Describe a loop's `meaning` key in the loop file reference, with the cost that a change stops the run until a person repins (`docs/GUIDE.md`)
- [x] T-78 [AC-2] Describe the new refusal under `lilcaddie observe` (`docs/GUIDE.md`)
- [x] T-79 [AC-19] Add a row for `lilcaddie residue [<run-id>]` to the site guide's command reference, which a test holds to the commands the command line lists, with eleven as the number of conformance checks there (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-80 [AC-41] Add check `C11` to the site guide's table of conformance checks, with eleven as their number (`packages/viewer/src/docs/sections/security.ts`)
- [x] T-81 [AC-41] Say eleven numbered checks where the site guide's how-to section counts them (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-82 [AC-41] Say eleven numbered checks where the site guide's list of terms counts them (`packages/viewer/src/docs/sections/terms.ts`)
- [x] T-83 [AC-25] Add the `meaning` key to the site guide's reference of a loop file (`packages/viewer/src/docs/sections/examples.ts`)
- [x] T-84 [AC-36] Build the viewer, then write the site's guide again with its `site_docs.mjs` script; it is not edited by hand (`site/docs.html`)
- [x] T-126 [R-5] Mark the forward `goto` hole closed, since a loop can no longer send a run forward on failure (`docs/THREAT_MODEL.md`)
- [x] T-127 [R-3] State that every shipped verdict rests on the agent's word and is listed in the residue (`docs/THREAT_MODEL.md`)
- [x] T-128 [R-16] Say where a person sees the residue, that `approve` prints it and records the approval in one command, and that `lilcaddie residue` reads it first (`docs/THREAT_MODEL.md`)
- [x] T-129 [R-19] Say an approver's key protects approvals only when it has a passphrase (`docs/THREAT_MODEL.md`)
- [x] T-130 [R-20] Add as open holes the run with missing or unreadable pins, the unsigned trust file and the kept viewer key (`docs/THREAT_MODEL.md`)
- [x] T-131 [R-27] Say a custom gate may state any basis, including one that keeps its pass out of the residue (`docs/THREAT_MODEL.md`)
- [x] T-132 [R-32] Narrow the five statements the review names (`docs/THREAT_MODEL.md`)
- [x] T-133 [R-3] [R-16] Match the guide's statements on the agent's word and on approval to the page (`docs/GUIDE.md`)
- [x] T-134 [R-33] Add `gate-tests/` to the trusted paths and rows for the new measures to "Security at a glance" (`docs/GUIDE.md`)
- [x] T-135 [R-34] Correct the statement that the viewer is read-only (`docs/GUIDE.md`)
- [x] T-136 [R-34] Correct the statement that the viewer is read-only (`SECURITY.md`)
- [x] T-137 [R-21] Say eleven numbered checks (`site/index.html`)
- [x] T-138 [R-33] Describe `rebuild.ts` and the wider `residue.ts` (`packages/core/src/engine/README.md`)
- [x] T-139 [R-33] Describe `policy_model.ts` (`packages/core/src/loop/README.md`)
- [x] T-140 [R-33] Describe the `residue` command (`apps/cli/src/commands/README.md`)
- [x] T-176 [R-44] Say that `C11` names a waiver or gate-result row its events state and the store lacks (`docs/GUIDE.md`)
- [x] T-177 [R-45] Say how a meaning file under a skipped folder is read and a wildcard there refused (`docs/GUIDE.md`)
- [x] T-178 [R-46] Say which gates state no basis, are shown as `files` and stay out of the residue (`docs/GUIDE.md`)
- [x] T-179 [R-46] [R-67] Correct the statements about document gates, verdicts, a missing basis, pins and linked meaning files (`docs/THREAT_MODEL.md`)
- [x] T-180 [R-47] Say that every approval path refuses when the residue cannot be read (`docs/THREAT_MODEL.md`)
- [x] T-181 [R-65] Add as an open hole that the viewer's approval is not tied to the residue it showed (`docs/THREAT_MODEL.md`)
- [x] T-182 [R-54] Name every start of the viewer that turns its buttons off (`SECURITY.md`)
- [x] T-183 [R-67] Name `meaningHashes` and the condition on a missing basis (`docs/ARCHITECTURE.md`)
- [x] T-209 [R-76] Say that the viewer lists the residue in its approval dialog (`docs/GUIDE.md`)
- [x] T-210 [R-92] Say that the viewer's approval also sends the held decisions (`docs/THREAT_MODEL.md`)
- [x] T-211 [R-92] Name `notApplicableOutcome` as what a skipping gate calls (`docs/ARCHITECTURE.md`)
- [x] T-212 [R-92] Say the policy model cites the guide and the architecture (`packages/core/src/loop/README.md`)
- [x] T-227 [R-103] Say that the fingerprint an observation records is taken after the command, once nothing else moved (`docs/GUIDE.md`)
- [x] T-228 [R-105] Name stopping sandbox containers and clearing Docker data among what the viewer can do (`SECURITY.md`)
- [x] T-229 [R-105] Name stopping sandbox containers and clearing Docker data among what the viewer can do (`packages/viewer/src/docs/sections/security.ts`)
- [x] T-230 [R-105] Name stopping sandbox containers and clearing Docker data among what the viewer can do (`site/index.html`)
- [x] T-231 [R-116] Say that `lilcaddie residue` lists each pass on a basis other than files, observed or approval (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-232 [R-117] Say that the fingerprint refusal names the files that may have changed (`docs/ARCHITECTURE.md`)
- [x] T-233 [R-117] Say that a gate saying it did not evaluate states `not-judged`, and that the refusal names the files that may have changed (`docs/THREAT_MODEL.md`)
- [x] T-234 [R-118] Say that where the guide is silent the policy model follows `policy.ts` (`packages/core/src/loop/README.md`)
- [x] T-235 [R-105] Regenerate the guide page from the viewer's docs sections (`site/docs.html`)
- [x] T-236 [R-105] Name stopping sandbox containers and clearing Docker data among what the viewer can do (`docs/GUIDE.md`)
- [x] T-255 [R-132] Say the viewer listens on `127.0.0.1` unless started with `--listen` (`SECURITY.md`, `docs/GUIDE.md`, `packages/viewer/src/docs/sections/security.ts`, `site/docs.html`)
- [x] T-256 [R-136] Say in the engine README that an `Engine` method may check before it delegates, as approving a run does (`packages/core/src/engine/README.md`)
- [x] T-259 [R-123] Say that the files left out of a reviewer's diff and excused while a command is observed are those lilcaddie wrote for this run (`docs/ARCHITECTURE.md`, `docs/GUIDE.md`, `docs/THREAT_MODEL.md`)
