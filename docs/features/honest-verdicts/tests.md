# Honest verdicts — tests

209 new tests in 12 new files, and one existing test changed. Run on
2026-12-18 before any of the feature exists: 200 of the new tests fail because
the behaviour is missing, 9 pass because they hold behaviour a criterion says
must stay as it is, and the changed existing test fails. The passing ones are
marked "(holds today)".

## Unit

- AC-25, AC-30, AC-31, AC-32 `packages/core/src/loop/meaning.test.ts` — 11 tests: "are kept, in the order written, when a loop names meaning files"; "are an empty list when a loop names no meaning files"; "may be exactly 50 patterns"; "may hold two dots inside a name, which reaches nowhere outside the repository"; "is refused at validation, naming the limit, when it names more than 50 meaning-file patterns"; "is refused at validation when a meaning-file pattern reaches outside the repository by …", once for each of six ways (a parent folder first, further in, with backslashes; an absolute path, on a drive, on a drive with backslashes).
- AC-11, AC-20 `packages/core/src/loop/gates_basis.test.ts` — 14 tests: "are observed, reported, exit-code, files and approval"; "that passes on the exit code alone says it was judged by exit code only" (AC-20); "that passes states the basis exit-code in its evidence"; "that fails states the basis exit-code in its evidence too"; the evidence gate "states the basis reported" for records the agent recorded and "states the basis observed" for runs lilcaddie observed; the output gate "states the basis reported, the value being the agent's"; the approval gate "states the basis approval"; and "states the basis files" as a file, grep, unchanged, scope, artifact and instructed gate.
- AC-39, AC-40 `packages/core/src/loop/policy_model.test.ts` — "is the same as the model's in action, rule and target for 1,000 generated cases" (AC-39); "fails with the smallest case found when a generated case makes the decision differ from the model" (AC-40). Generated with `fast-check` under a fixed seed.
- AC-36, AC-37, AC-38 `packages/core/src/project/threat_model_doc.test.ts` — 7 tests: "has the headings "What a passed run guarantees", "What is trusted" and "Known holes"" (AC-36); "lists at least one entry under "Known holes""; "gives every entry under "Known holes" a status of "open" or "closed"" (AC-38); "a link to the threat-model page is in the security policy", "is in the guide's "Security at a glance" section", "is in the architecture document" (AC-37); "is in the index of documents" (AC-36).
- AC-21, AC-22, AC-23, AC-24, AC-11 `packages/harness/src/gates_basis.test.ts` — 29 tests. The mutation-score gate: "says in the pass message that the score is as the agent reported it, when no mutation command is set" (AC-21); "says in the pass message that the command exited 0 while the score itself is as the agent reported it, when a mutation command is set" (AC-22); "records the basis `reported` in the evidence" of a pass without a command, a pass with one, a failure below the minimum, a failure of the command, and a missing document (AC-23). `notApplicableOutcome`: "returns null when the output the agent set makes the gate apply"; "returns null when the gate has no condition on it"; "passes with the basis `reported`, the output and its value in the evidence when an output the agent set makes the gate not apply"; "names the output and its value in the pass message and says it is as the agent set it"; "passes on a return visit without the basis `reported`"; "passes before a person has approved the phase without the basis `reported`" (AC-24). And one case for each of the sixteen shipped gates, "a shipped gate that an output the agent set makes not apply carries the basis `reported`" (AC-24, AC-11).
- AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-15 `packages/harness/src/report_residue.test.ts` — 72 tests, six for each of the twelve shipped reports: "shows the basis `reported` of a gate result as reported (the agent's word)" (AC-11); "shows the basis of each gate result that is not `reported` as its own word" (AC-11); "marks a gate result that was judged but not enforced as "not enforced", and no other" (AC-12); "lists every waiver, break-glass, repin and accepted change under the exceptions heading, one line each" (AC-7, AC-8, AC-9, AC-10); "writes "None" under the exceptions heading when the run has no exceptions" (AC-13); "lists the first 200 entries, followed by one line stating how many more there are" (AC-15).
- AC-35 `packages/core/src/engine/meaning_files.test.ts` — "is the same list of definition paths, with no meaning file among them" (holds today).

## Integration

- AC-1, AC-2, AC-3, AC-4, AC-5, AC-6 `packages/core/src/engine/observe_tree.test.ts` — 10 tests: "stores one observed record bound to the tree when the tree is the same after the command as before it" (AC-1, holds today); "stores the observed record when the command writes only a file git ignores" (AC-1, AC-2, holds today); "refuses, saying the work changed while the command ran, when a file git does not ignore appears during the command" (AC-2, AC-3); "refuses when a file git tracks is changed during the command" (AC-2, AC-3, AC-4); "stores no observed record that an evidence gate counts when the observation is refused" (AC-3); "names in the error the file that changed" (AC-4); "names all 10 files in the error when exactly 10 changed" (AC-4); "names the first 10 files in the error, and says 1 more changed, when 11 changed" (AC-4); "says in the hint to stop editing and observe the command again" (AC-5); "refuses as it does today, storing nothing" for a command no gate names (AC-6, holds today).
- AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-33, AC-34, AC-35 `packages/core/src/engine/meaning_files.test.ts` — 17 tests: "records a hash of each named file that exists, together with the names of those that do not" (AC-25); "records a hash of every file a pattern matches" (AC-25); "starts the run when the patterns match exactly 500 files" (AC-33); "refuses to start the run, naming the count and the limit, when the patterns match 501 files" (AC-33); "refuses to judge the phase, with the drift error, when a meaning file's content differs from what was recorded at the start" (AC-26); "names the file in the drift error" (AC-34); "names the file in what the status says of the drift" (AC-34); "treats as drift a meaning file that did not exist at the start of the run and exists now" (AC-27); "treats as drift a file that a pattern did not match at the start of the run and matches now" (AC-27); "treats as drift a meaning file that was removed after the start of the run" (AC-26); "judges the phase when the meaning file is as it was at the start" (AC-26); "records the meaning files' current hashes as the run's new pins when a person repins" (AC-28); "judges the phase under the changed meaning file once a person has repinned" (AC-28); "refuses an agent that asks to repin, changing no pin" (AC-29); and, holding today, "judges the phase as it does today when a project file changed after the run started" (AC-30), "refuses an agent that asks to repin as it does today, changing no pin" (AC-29, AC-30), "leaves a meaning file out of the definitions and their digest" (AC-35).
- AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-17, AC-19 `packages/core/src/engine/run_residue.test.ts` — 29 tests. The empty residue: "has no entries and a total of 0" (AC-17); "is the residue of the current run when no run is named"; "is given by the package's own function for a store and a run"; "prints as one line saying the run rested on no exceptions" (AC-17); "leaves out an enforced pass that stood on the content of files". Entries: a waiver "has its scope, its reason, who recorded it and that no person has confirmed it", "shows that a person confirmed it once one has", "is marked as used once a judging set a finding aside under it" (AC-7); a break-glass "has its reason, its paths and its expiry" (AC-8) and "is followed by each change accepted under it, with the path" (AC-10); a repin "has who made it and when" (AC-9); gate results "are the latest passes that stood on the agent's word or on an exit code, and the gates judged but not enforced" (AC-11, AC-12) and "list a gate judged twice once, as it was last judged". Order and length: "is the order the records were made in, whatever their kind"; "is the same both times a run with no new records is asked for it" (AC-14); "gives all of exactly 200 entries"; "gives the first 200 of 201 entries in record order and says there are 201" (AC-15). The lines a person is shown: five tests, among them "keep a waiver's reason on one line and drop its control characters" and "end the first 200 of 201 entries with one line saying there is 1 more" (AC-19, AC-15). The review's narrower residue: "has no waiver that the run's wider residue lacks", and "is as it was: the waivers a judging used, each with its id, gate, scope and reason" (holds today). What a report is rendered from: "gives each gate its basis, "files" where the gate stated none, and keeps whether it was enforced" (AC-11, AC-12); "says there are no exceptions for a run with no waiver, break-glass, repin or accepted change" (AC-13); "holds the run's exceptions: the waiver, the break-glass and the change accepted under it"; "holds a waiver of the run with its scope, its reason and who recorded it"; "gives the same bytes both times the same run is rendered with no new records" (AC-14).
- AC-41, AC-42, AC-43, AC-44 `packages/core/src/engine/rebuild.test.ts` — 9 tests: "reports no difference for a record made by a run with evidence, an output, an approval, a waiver, gate results and a break-glass" (AC-41); "reports the table, the row's id and the field when a stored … differs from its event", once for each of evidence, an output, an approval, a waiver, a gate result and a break-glass (AC-41, AC-42); "reports gate results as "not comparable", naming the fields their events do not carry" (AC-44); "finishes the comparison of a record of 10,000 events within 5 seconds" (AC-43).
- AC-41 `packages/core/src/engine/engine_assurance.test.ts` — the existing test "passes every check for a run that went by the rules" now expects an eleventh check, `C11`.
- AC-16, AC-17, AC-18, AC-19 `apps/cli/src/cli_residue.test.ts` — 8 tests: "prints the run's residue, a waiver with its id and reason, before it records the approval" (AC-16); "prints one line saying the run rested on no exceptions and no reported or exit-code-only passes, where the residue is empty" (AC-17); "refuses an agent that asks to approve a run, as it does today, recording no approval" (AC-18, holds today); `lilcaddie residue` "prints the residue of the live run, a waiver with its id and reason, without approving", "prints only the one line saying the run rested on no exceptions, where the residue is empty, without approving", "prints the residue of a run named by its id, without approving", "prints the same residue the approval prompt prints", "refuses a run id that is not one, storing nothing" (AC-19).

## End to end

None: every path a person takes here ends at a command's output or a rendered report, and the integration tests run those commands and render those reports against a real store.

## What the tests fix that the plan left open

- The new conformance check is the last one, `C11`. Putting it sixth, as T-65 says, would change the ids of `C06` to `C10`, which other tests, the guide and a CLI message cite.
- The data a report is rendered from carries `basisShown` beside `basis` on each gate ("reported (the agent's word)" for `reported`, otherwise the basis itself), because a template cannot compare values. Reports print `basisShown`.
- `exceptions` in that data is `{none, entries: [{type, text}], more}`; a report prints `- <type>: <text>` under `## Exceptions`, `None` when there are none, and `And <n> more, not listed here.` past 200.
- The residue is `{entries, total}`, with entries of type `waiver`, `break-glass`, `repin`, `accepted` and `gate`.
- Gate results: the fields their events carry are compared, and `attempt` and `message` are named "not comparable" without failing the check.
- A threat-model entry is a top-level `- ` line under "Known holes" holding `(open)` or `(closed)`.

## Not tested

- A person's waiver that belongs to no run and that no judging used: the spec ("in force for the run") and T-24 ("the run's waivers") differ on it.
- Whether the approval residue should also hold the evidence caveats the review's residue holds; only waivers are held to it.
- T-9 (an unnamed command costs no git call), T-57 (ten meaning files named), T-66 (pages of 1,000) and `site/docs.html` (T-79): not observable from outside, or already held by an existing test.

## Second visit

The build showed three existing assertions that the feature changes, and one existing test that already holds a file the plan had left out. Changed on 2026-12-19, in the Integration level:

- AC-11 `packages/core/src/engine/engine_assurance.test.ts` — "passes while every change is inside them" now expects the scope gate's evidence to carry `basis: 'files'`.
- AC-41 `apps/cli/src/cli_assurance.test.ts` — the two tests that read the conformance summary now expect "11 of 11 checks pass" and "1 of 11 checks fail".
- AC-19 `apps/cli/src/docs.test.ts` — the existing test "has a row for every command the command line lists" fails until the site guide's command reference has a row for `lilcaddie residue`; it is unchanged.

## Third visit

The code review (review.md) sent the work back with 34 findings. Added or corrected on 2026-12-19; each test is named in its file for the behaviour, and the finding it answers is given here. Expected values were worked out from the plan's tasks T-85 to T-140 and decisions D-10 to D-12.

### Unit

- AC-45 `packages/core/src/loop/definition.test.ts` — "a phase whose onFail goes to another phase": refuses a `goto` to a later phase and to the next phase, naming both; accepts one to the same phase and to the first phase (R-5, D-10).
- AC-11 `packages/core/src/loop/gates_basis.test.ts` — "a gate that could not judge states the basis not-judged" (thrown, command not run, unregistered custom gate, malformed custom answer; R-18); "a custom gate that states its own basis keeps the basis it stated" (R-23).
- AC-25, AC-32 `packages/core/src/loop/meaning.test.ts` — a wildcard under a folder the walk skips is refused (R-14); `..` in a brace alternative is refused (R-24); one file under `node_modules` with no wildcard is kept.
- AC-39, AC-40 `packages/core/src/loop/policy_model.test.ts` — the generator reaches small token budgets and counts; four examples of the token budget; the review's mutant (`tokens ?? 1`) is found by the generated cases (R-15).
- `packages/shared/src/text.test.ts` — `namedFew`: empty, one, exactly ten, eleven with a limit of ten, one of three (R-12).
- AC-11 `packages/harness/src/gates_basis.test.ts` — `output-equals` states `reported` with the output and its value on pass and fail (R-3); `accessibility-check` and `visual-check` pass on `has_ui` false with `{basis: 'reported', output: 'has_ui', value: false}` and say so (R-4); they state `reported` and `exit-code` where they said `report` and `command` (R-2); the sixteen skippable gates, skipped on a return visit, state `reported` and the output (R-17). Two existing tests of this run, which held the return-visit skip and the before-approval pass to carry no `reported`, now expect `{basis: 'reported', output: 'review_verdict'}` and `{basis: 'not-judged'}` (R-17).
- AC-11 `packages/harness/src/report_residue.test.ts` — each of the twelve reports prints `not-judged` as "not judged" and a stated word outside the five as stated; the helper takes the display wording from core's `basisShown` instead of a copy (R-23, D-12).
- AC-16 `packages/core/src/device/page.test.ts` — the device page lists the residue before it offers the passkey, and the one line of an empty residue (R-16, D-11).
- AC-36, AC-37, AC-38 `packages/core/src/project/threat_model_doc.test.ts` — every hole opens with its status whatever its list marker; the forward-`goto` hole is closed; the missing-pins, trust-file and kept-viewer-key holes are open; links sit in their sections and every anchor resolves (R-22, R-5, R-20).
- AC-41 `packages/viewer/src/docs/site_index.test.ts` — the front page says eleven numbered checks, as many as `lilcaddie conformance` runs (R-21).

### Integration

- AC-7, AC-11, AC-16 `packages/core/src/engine/run_residue.test.ts` — a command printing 20,000 characters keeps `exit-code` and stays in the residue, in both cut forms (R-1); stated words outside the five are shown as stated and their passes listed (R-2); results recorded before bases were stated take their built-in gate type's basis (R-10); a person's waiver with no run is listed before any judging used it (R-9); a failed enforced `reported` gate is left out, and 203 exceptions give 3 more (R-23).
- AC-1, AC-2 `packages/core/src/engine/observe_tree.test.ts` — refuses, recording nothing, when the tree cannot be read after the command (R-8); refuses when an already-dirty file is changed again (R-23).
- AC-41 `packages/core/src/engine/rebuild.test.ts` — C11 fails, naming the table, for a deleted waiver row and for the last gate-result row of a judging (R-6).
- AC-25 to AC-28 `packages/core/src/engine/meaning_files.test.ts` — a file under `node_modules` named with no wildcard is hashed and its change is drift; a pattern naming a folder refuses the start; `repin` at exactly 500 files records, at 501 refuses (R-14, R-11).
- AC-16 `packages/core/src/device/server.test.ts` — the task JSON carries `residue: {entries, total}` for an approval and for a page that stays open (R-16).
- AC-16 `packages/viewer/src/server.test.ts` — a run's detail carries `residue: {entries, total}`, as `lilcaddie residue` prints it (R-16).
- AC-16, AC-18 `apps/cli/src/cli_residue.test.ts` — `approve <run-id>` prints the named run's residue and still refuses an agent (R-23); an unreadable residue is said in "The run's residue could not be read:" and an agent is still refused as human-only (R-25).
- AC-11 `packages/harness/src/flows.test.ts` — three existing assertions of the accessibility and visual gates now expect `exit-code` and `reported` where they held `command` and `report` (R-2).

### End to end

None added: the flows tests above already run the gates inside a whole run.

### Not tested

- R-7: a change between the after-command comparison and the fingerprint cannot be made to happen from a test.
- R-29, R-30, R-31: an unreadable stored key, a read past 5,000 rows of one kind and a control character in a file name have no cheap deterministic set-up here (the last is not portable on Windows).
- The viewer's approval dialog (T-110): the viewer has no component-rendering test set-up and the dialog draws through a portal; it is tested through the API it reads, and is checked by screenshot in the verify phase.

## Fourth visit

The build stored a gate's basis in long, cut evidence (T-88, R-1), as the third visit's tests asked; one existing test held the cut waiver evidence to its old exact form. Corrected on 2026-12-19, as the owner agreed:

- AC-11 `packages/core/src/engine/waivers.test.ts` — "does not mark a waiver that covered more findings than a gate's evidence holds whole" now expects `{"basis":"files","cut":true,"waivedCount":60,"waivers":[…]}` (T-143).
- AC-45 `packages/harness/src/flows.test.ts` — the loop the four "a verdict routes the run" tests build put `judge` before `build`, so "a phase that goes back names the phase it goes back to" sent the run forward, which AC-45 now refuses; the loop now starts in `build` and is advanced into `judge`, so the route goes back as the test says. The other three keep their expectations.

## Fifth visit

The second code review (2026-12-19) sent the work back. Tests added or corrected for its findings and for decision D-13 (every approval path refuses when the residue cannot be read). Each names the finding it answers; the criteria are those the finding concerns.

### Unit

- AC-1, AC-2, AC-4 `packages/core/src/engine/observe_tree.test.ts` — "refuses, recording nothing, when the command stages a file it does not change" (R-37); "names in the refusal the file that was staged"; "records the observation: a file lilcaddie wrote is not the work changing" (R-38).
- AC-26 to AC-31 `packages/core/src/engine/meaning_files.test.ts` — "still answers its status, saying in the drift how many files the patterns name and the limit"; "refuses to judge the phase with the drift error, whose hint does not ask for a change to the loop, changing nothing" (R-35); "is the hashes the run was checked against before its gates ran, even where a gate's command then changed a meaning file" (R-36); "refuses, naming it and changing no pin" (R-59); "refuses to start the run, naming the file and saying it leads outside the repository" (R-60).
- AC-26 to AC-31 `packages/core/src/engine/meaning_unreadable.test.ts` (new) — "still answers its status, naming the file in the drift"; "refuses to judge the phase with the drift error, naming the file and changing nothing" (R-35); "refuses, naming the file, and starts no run" (R-60).
- AC-32, AC-33 `packages/core/src/loop/meaning.test.ts` — "is refused at validation when one expansion of the group reads as `..`" (R-56); "is refused at validation, naming the folder"; "is refused at validation when it is longer than 1,000 characters" (R-57); the two loop-hash tests (R-70).
- AC-12, AC-13 `packages/core/src/loop/gates_basis.test.ts` — "is the basis %s states when it judges", for each built-in gate (R-39).
- AC-11, AC-14 to AC-18 `packages/core/src/engine/run_residue.test.ts` — "is kept as JSON of at most 16,000 characters that keeps its basis" (R-40); "a residue whose read stopped at its cap" (R-42); "a residue whose repin event holds a payload that is not JSON" (R-43); "the residue as shown where a person approves" (R-48, D-13); "stays in the residue, its basis cut to its first 200 characters" (R-58).
- AC-41 to AC-44 `packages/core/src/engine/rebuild.test.ts` — the row-id assertions made exact (R-41); "refuses with E_STORE and a hint, and changes nothing stored" (R-43); the not-comparable sentence (R-70).
- AC-11 `packages/core/src/engine/engine_assurance.test.ts` — "covers no change, and the refusal names it" (R-62).
- AC-20 to AC-24 `packages/harness/src/gates_basis.test.ts` — the return-visit skip names the output, its value and `reported`, for the sixteen gates and for `unlessSet` (R-51, corrected to T-157); visual-check with no command states `reported` (R-52); the comment naming the old function corrected (R-69).
- AC-14, AC-15 `packages/harness/src/report_residue.test.ts` — "says "at least" in the line stating how many more there are, where the read stopped at its cap", for the twelve reporting flows; the data typed from core (R-55).
- AC-16 `packages/viewer/src/web/actions.test.ts` — `runApprovedBy` for a run, a decision, other actions and no target (R-49).
- AC-16 `packages/viewer/src/web/client.test.ts` (new) — `readResidueForApproval` answers, refuses when its limit passes, refuses with the viewer's words (R-49, T-185).
- `packages/shared/src/text.test.ts`, `packages/core/src/project/threat_model_doc.test.ts` — leftovers removed (R-69).

### Integration

- AC-16, AC-18 `apps/cli/src/cli_residue.test.ts` — "refuses a person's approval where the run's residue could not be read, saying why, and records no approval" (R-47, R-50, D-13).
- AC-16 `packages/viewer/src/server.test.ts` — "still serves a run's detail where its residue could not be read, the residue saying why and marked not readable, approving nothing"; "declares in a run detail's own schema whether the residue could be read, true where it could"; two residue tests corrected to `readable: true` (R-47, R-48, R-50).
- AC-16 `packages/viewer/src/act.test.ts` — "refuses to approve a run whose residue could not be read, saying why, and records nothing" (T-184).
- AC-16 `packages/core/src/device/server.test.ts` — "sends the page a residue that could not be read as not readable, its lines saying why, and records nothing"; "refuses a signed answer for a run whose residue could not be read, saying why, and records nothing" (T-184); three residue tests corrected to `readable: true` (R-48).
- AC-16 `packages/core/src/device/page.test.ts` — the page refuses where the residue is unreadable or missing (R-50).
- AC-24 `packages/harness/src/flows.test.ts` — "work with a user interface needs a screenshot" corrected to basis `reported` (R-52).

### End to end

None: the approval paths are each exercised at their own server or command, which is the whole path a person takes.

### Not tested

The viewer dialog's disabled Approve while it waits: the viewer has no DOM test environment, so the wait is tested through `readResidueForApproval`, which the dialog calls. Redundant tests R-69 names stay, since removing a test is forbidden.

## Sixth visit

Two expectations from the fifth visit were wrong, and the build could not pass them (2026-12-19):

- AC-16 `apps/cli/src/cli_residue.test.ts` — "refuses a person's approval where the run's residue could not be read, saying why, and records no approval": its setup leaves the run waiting on a person, so the state before approving is `escalated`, not `active`.
- AC-24 `packages/harness/src/flows.test.ts` — "a review that asks for changes sends the work back to where tests are written, and it can come forward again": the return-visit skip now names the output, its value and the basis (R-51), so the message expected is the new one.

## Seventh visit

The third review (R-72 to R-98) sent the work back. Tests added or corrected for the findings that concern them; no test was weakened, renamed or deleted.

### Unit

- AC-1, R-72 `packages/core/src/engine/observe_tree.test.ts` — "records the observation: a file lilcaddie wrote is not the work changing" now also checks that the observed gate counts the record.
- AC-1, R-74 `packages/core/src/engine/observe_tree.test.ts` — "refuses, naming the file, when the command edits a file lilcaddie wrote so that it no longer is as lilcaddie wrote it, recording nothing"; "refuses with the message and the hint that say the work could be read before the command and not after it".
- AC-1, R-90 `packages/core/src/engine/observe_tree.test.ts` — "refuses, recording nothing, when git cannot be asked for the fingerprint because the files lilcaddie wrote are too many to name to it".
- AC-25, R-73 `packages/core/src/engine/meaning_files.test.ts` — a meaning file whose folder becomes a link out of the repository: the status still answers with drift; judging refuses with `E_DRIFT`, recording nothing.
- AC-34, R-75 `packages/core/src/engine/rebuild.test.ts` — "names a waiver row in force that no waiver event states, by its id and the column that names its event"; two bare-number matches now check exact text (R-98).
- AC-32, R-80 `packages/shared/src/glob_safety.test.ts` — `braceExpansions` (4 tests) and `hasGlobSyntax`, with exact values.
- AC-7, R-83, R-84 `packages/core/src/loop/gates_basis.test.ts` — a custom gate that says it did not evaluate is `not-judged`; a basis is kept where evidence too large to record is replaced.
- AC-12, R-95 `packages/core/src/engine/run_residue.test.ts` — the residue leaves out exactly `observed`, `files` and `approval` of `GATE_BASES`.
- AC-16, R-79 `packages/core/src/engine/run_residue.test.ts` — `residueSent` gives the residue as a page is sent it, readable and not.
- AC-39, R-98 `packages/core/src/loop/policy_model.test.ts` — imports the model statically.
- AC-16, R-77 `packages/viewer/src/web/actions.test.ts` — `mayApprove`: approving a run waits for a readable residue; other actions do not.
- AC-16, R-78 `packages/viewer/src/web/client.test.ts` — the residue read is aborted at its limit and when the dialog closes.
- AC-16, R-86 `packages/core/src/device/page.test.ts` — no approval is offered where the residue does not say it could be read; two fixtures now say `readable: true`.
- AC-7, R-81, R-82, R-85, R-95 `packages/harness/src/gates_basis.test.ts` — visual-check states `report` where it read a report; tests-run's return-visit message states no basis its evidence contradicts; the security scan with no tool states `reported`; the gate library's basis words are core's.

### Integration

- AC-16, R-88, R-89 `apps/cli/src/cli_residue.test.ts` — a refused approve says why once, on stderr; `lilcaddie residue` says an unreadable residue as `approve` does.
- AC-16, R-98 `packages/viewer/src/server.test.ts` — uses the `waitingOnNothing` helper.

### End to end

None added: the integration tests reach every changed path.

## Ninth visit

The fourth review (R-99 to R-120) sent the work back. Tests added or corrected in `packages/core` for R-99, R-100, R-101, R-102, R-106, R-110, R-111 and R-113; no test was weakened, skipped, renamed or deleted. Each new test fails now because the behaviour is missing.

### Wordings chosen here, for the build to match

- R-99 (T-215, D-14). Where a record of the run's exceptions cannot be read, a report lists it as one entry of `exceptions.entries` whose `type` is the record's kind (`break-glass`, `repin` or `accepted`) and whose `text` is, with `N` the sequence number of the event that made the record:

  ```text
  the record made by event #N cannot be read, so it is not listed here. Run `lilcaddie ledger verify` to see whether it was edited; the run cannot be approved until it is repaired.
  ```

  A template that prints `- {{type}}: {{text}}` gives `- break-glass: the record made by event #N cannot be read, …`. `none` is false, `more` 0 and `atLeast` false where it is the only entry. `runResidue`, which approval reads, still refuses with `E_STORE` (D-13).

- R-101 (T-213). The refusal where the fingerprint cannot be taken after the command keeps its message, `The fingerprint of the work could not be taken from git after the command ran, so nothing was recorded: without it the result cannot be tied to the files it ran on.`, with code `E_CONCURRENT`, and its hint becomes:

  ```text
  Either git was given more files than its command line holds (lilcaddie names to it each file it wrote for this run), or git could not answer. Check that git answers in this repository (`git status`), then observe the command again. If git answers and the refusal stays, this run has written too many files for a command to be observed: a person can abort it with `lilcaddie abort` and start a new one.
  ```

### Unit

- R-99 `packages/core/src/engine/run_residue.test.ts`, "a report rendered where a break-glass of its run cannot be read (R-99, D-14)": "judges the gates, the invariant gate failing with its own message, and the report lists a line naming the record" (`checkGates` answers; the invariant gate's whole message, ending "The paths stored for break-glass #ID cannot be read, so it covers nothing: a person must give a new one."; the rendered report and the data it was rendered from; no `invariant.accepted`); "advances to a retry on the invariant gate, in place of refusing"; "lists the line in the run exceptions as a report gets them".
- R-100 `packages/core/src/engine/meaning_walk.test.ts` (new), "the meaning files a wildcard under one folder names (R-100)": "are found without listing a folder outside the pattern's literal start" watches the file system's folder listings (`node:fs` `readdirSync`, passed through unchanged; the code under test is not mocked) while `status` reads the pins of a run whose meaning is `config/**/*.json`, and expects `config` and `config/deep` listed and `other`, `other/deep` not. With no meaning files, `status` lists no folder at all, so the listings of `other` come from the meaning walk alone. A folder of more than 500 files the pattern cannot match, or an unreadable folder, gives nothing to observe: the walk filters what it lists and passes over a folder it cannot list without a word. "still names in the drift a file added under the pattern's folder, and none added elsewhere" guards the result and passes now.
- R-101 `packages/core/src/engine/observe_tree.test.ts`, "observing a command when the fingerprint of the work cannot be taken, in words (R-101)": "refuses with the message, and the hint that names its cause and what a person can do, recording nothing".
- R-102 `packages/core/src/engine/meaning_unreadable.test.ts`, "repinning a run whose meaning file can no longer be read (R-102)": the repin refusal's hint is `MEANING_UNREAD_HINT`'s text, its first line the unreadable file, nothing stored changed. `packages/core/src/engine/meaning_files.test.ts`, "repinning a run whose meaning files cannot be read as when it started (R-102)": the same hint where the patterns now match 501 files and where a named file's folder became a link out of the repository.
- R-110 `packages/core/src/loop/meaning.test.ts`, "a meaning pattern naming a file under the folder lilcaddie keeps its state in (R-110)": `parseLoop` refuses `.lilcaddie/state/lilcaddie.db`, `./.lilcaddie/state/lilcaddie.db`, `.lilcaddie\state\lilcaddie.db` and `.lilcaddi?/state/*.db` with `E_INVALID_DEFINITION`, naming `.lilcaddie/state`.
- R-111 `packages/core/src/work/work_source.test.ts`, "names the first five of seven differing pieces and says how many more there are (R-111)" (C10, exact detail); `packages/core/src/engine/rebuild.test.ts`, "names the first five of seven differing rows and says how many more there are (R-111)" (C11, "… evidence row 5 (summary) and 2 more.").
- R-113 `packages/core/src/engine/meaning_unreadable.test.ts`, "a run whose meaning file can no longer be read, in words (R-113)": the whole drift, with "the meaning file" in lower case after "started under: ".

### Expectations corrected

- R-106 (T-216) `packages/core/src/engine/run_residue.test.ts`, "the residue as a page is sent it": both tests no longer expect `total` in what `residueSent` gives. Their names still say "its total" and "a total of 0", since a test may not be renamed here; the build may bring the names into line.
- R-113 (T-224) `packages/core/src/engine/meaning_files.test.ts`, "a meaning file named with no wildcard whose folder becomes a link out of the repository during a run": both exact expectations now read "started under: the meaning file …". `meaning_unreadable.test.ts` held no exact expectation of the drift, so the R-113 test above was added there.

### Ninth visit: the approval paths and the gate library

- AC-16, R-104 `packages/core/src/device/page.test.ts` — "shows the residue's section, holding one line per entry in order, where the residue could be read"; "shows the residue's section, holding the lines that say why, where the residue could not be read". The page's stand-in now keeps each element's children.
- AC-16, R-106 `packages/core/src/device/server.test.ts`, `packages/core/src/device/page.test.ts`, `packages/viewer/src/server.test.ts`, `packages/viewer/src/web/actions.test.ts`, `packages/viewer/src/web/client.test.ts` — corrected: the residue a page is sent has no `total`, and the served schema refuses one. Five of these tests keep "total" in their names, which the rules of this phase forbid changing.
- AC-16, R-107 `packages/viewer/src/web/actions.test.ts` — "tells a decision from every other kind of id as `@lilcaddie/shared` does".
- AC-16, R-114 `packages/viewer/src/web/client.test.ts` — "aborts its request when the caller's signal aborts, and when the limit passes, in a browser without `AbortSignal.any`".
- AC-7, R-109 `packages/harness/src/gates_basis.test.ts` — "notApplicable, kept for the gates people wrote, gives the sentence a gate that does not apply passes with": ten tests of its exact sentence for a return visit, a phase not yet approved and an output that makes the gate not apply, and of `null` where the gate applies.

## Eleventh visit

The fifth review (R-121 to R-142) sent the work back. These tests answer its findings; the code that makes the failing ones pass is T-237 to T-256 in `plan.md`.

### Wordings chosen here, for the build to match

- R-122, the refusal when the fingerprint cannot be taken before the command: `The fingerprint of the work could not be taken from git before the command ran, so the command was not run and nothing was recorded: without it a result cannot be tied to the files it ran on.` The hint stays the one R-101 gave.
- R-128: the evidence of `security-scan` where a scanner ran gains `basis: 'exit-code'` and no other key.
- R-129: the existing refusal, `reaches outside the repository: write a path or a pattern inside it, with no ".." part and no absolute path`.

### Unit

- AC-1 `packages/core/src/engine/observe_tree.test.ts`: "does not run the command, and refuses with the message that says the fingerprint could not be taken before it, recording nothing" (R-122, fails now); "records the observation, bound to the tree, though the files another run wrote are more than git could be given" (R-123, fails now).
- AC-31 `packages/core/src/engine/meaning_walk.test.ts`: "are found without listing any subfolder of the repository when the pattern is `*.json`", "are found without listing `config/deep` when the pattern is `config/*.json`", "are found without listing a folder two below `config` when the pattern is `config/*/x.json`" (R-121, fail now); "are, for `*.json`, the files at the root that end in `.json` and none in a folder below it" and "still include, for `config/**/*.json`, a file added in `config/deep`, named in the drift" (pass now); under "the folder a wildcard meaning pattern is walked from", the junction, the folder named in another case, the nested checkout and the folder that cannot be read (R-125, pin branches that exist, pass now).
- AC-32 `packages/core/src/loop/meaning.test.ts`: "a meaning pattern whose brace group holds an absolute path", two rows (R-129, fail now); "a meaning wildcard under the folder lilcaddie keeps its definitions in" (R-130, passes now); "is kept when it reaches a folder named state only through `**`" (R-138, passes now).
- AC-16 `packages/core/src/engine/run_residue.test.ts`: the three tests under "the residue as shown where a person approves" now call `residueSent` (R-124, pass now).
- AC-16 `packages/core/src/device/page.test.ts`: "offers to make a passkey, with no residue line and no refusal, on an enrolment, which carries no residue" (R-127, passes now).
- AC-11 `packages/harness/src/gates_basis.test.ts`: "the security-scan gate states the basis `exit-code` when a tool ran", three tests (R-128, fail now).
- AC-32 `packages/core/src/work/reservations.test.ts` and `packages/harness/src/commands.test.ts`: a parent folder written with a backslash is refused, one row each (R-131, pass now: both callers already refuse it, and the shared rule must keep that).

### Integration

None added: each finding is decided by one function or one gate script.

### End to end

None added: no finding changes a path a person takes from end to end.

### Expectations corrected

- `observe_tree.test.ts`, "refuses with the message, and the hint that names its cause and what a person can do, recording nothing": its set-up cannot take the fingerprint before the command, so after R-122 it gets the refusal that says "before"; its constant `FINGERPRINT_UNTAKEN` now holds that message. It fails now.
- `meaning.test.ts`, "a meaning wildcard under the folder lilcaddie keeps its state in › is refused at validation, naming the folder": it expects `.lilcaddie/state` in place of `.lilcaddie` (R-130).
- `run_residue.test.ts`: the three tests of `residueForApproval` moved to `residueSent`, keeping their names, without their `total` (R-124).

### Not tested

- R-128's report line: the step that turns a gate's evidence into a report's basis is internal to the residue module and reached only through a whole engine run; the gate's evidence is pinned instead.
- R-131's brace groups in reservations and commands: neither caller refuses `{..,a}/x` today, and making them would change what they accept, which is outside this feature.

## Thirteenth visit

The sixth review (R-143 to R-154, narrowed to the fifth review's fixes) sent the work back. These tests answer its Important findings; T-260 to T-262 in `plan.md` make the failing ones pass.

### Wordings chosen here, for the build to match

- R-146: the refusal when the fingerprint cannot be taken after the command keeps its message and takes the hint `Check that git answers in this repository (\`git status\`), then observe the command again.`
- R-147: a cut value shows 40 characters of its JSON form followed by `…`; the evidence keeps the whole value.
- R-145: `namedFew` of an empty list is the empty string, whatever the total.

### Unit

- AC-14 `packages/core/src/engine/run_residue.test.ts`: "names both records in one plural sentence where two break-glass records cannot be read, recording no acceptance" (R-143, passes now).
- AC-31 `packages/core/src/engine/meaning_unreadable.test.ts`: "refuses to judge the phase with both sentences and both hints, the meaning files first, changing nothing" (R-144, passes now).
- AC-14 `packages/shared/src/text.test.ts`: "counts the items it was not given when a total larger than the list is passed" and "names every item it was given and counts the rest when the total is one more than the list" (pass now); "is empty for an empty list even when a total is passed" (R-145, fails now).
- AC-1 `packages/core/src/engine/observe_tree.test.ts`: "refuses with the message and a hint that names only git failing, recording nothing", with real git made to fail only after the command (R-146, fails now on the hint).
- AC-11 `packages/harness/src/gates_basis.test.ts`: "shows a 60-character value cut at 40 characters of its JSON form and marked as cut, keeping the whole value in the evidence, on a return visit" (R-147, fails now on the mark).

### Integration

None added: each finding is decided by one function.

### End to end

None added: no finding changes a path a person takes from end to end.
