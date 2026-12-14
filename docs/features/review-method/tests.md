# The review method on the record — tests

## Unit

The gate, called with hand-made records (`packages/core/src/loop/gates_method.test.ts`):

- AC-11 — "counts a record that states none, with the message it has always had"; "says nothing more of a record made by a separate session"
- AC-9 — "passes on a record made by the session that wrote the work, and states its caveat"; "states a caveat two records share once"
- AC-7 — "counts only the records that state one"; "counts a record of either method"
- AC-8 — "fails when records exist and none says how it was made, naming the two methods"; "fails one short of its minimum, saying how many were counted"; "fails with the message it has always had when no record exists at all"
- AC-10 — "does not count a record made by the session that wrote the work, and says why"; "counts the record of a separate session beside one it refuses"; "gives both reasons when one record has no method and another a caveat"
- AC-7, AC-10 — the loop file: "may refuse a caveat on evidence an agent reports"; "may not need a method of a command lilcaddie ran itself"; "still may not set an exit code on evidence an agent reports"; "may not set needsMethod to anything but true or false"

## Integration

Recording through the engine, with a real store (`packages/core/src/engine/evidence_method.test.ts`):

- AC-1, AC-6 — "keeps "separate" in the row and in the event, with no caveat"
- AC-2, AC-3, AC-6 — "keeps "author" with the caveat that the session that wrote the work made it"
- AC-4 — "keeps a record with no method as it always was"
- AC-5 — "refuses a method that is neither of the two, and records nothing"
- AC-23, AC-24 — "is refused when there is no run, as evidence without a method is"
- AC-25 — "refuses another agent its evidence with a method, and records nothing"
- AC-26 — "keeps the method on a record of another kind, and gives it no residue"
- AC-18 — "says the checks left nothing aside when there is no waiver and no caveat"
- AC-17, AC-19 — "names a waiver that set a finding aside, with its gate, scope and reason"; "does not name a waiver that set nothing aside in this run"; "names a caveat on the run’s evidence, with the kind of the record"; "puts waivers before caveats, one line each, and says who to give the list to"
- AC-22 — "gives all of exactly 50 entries"; "gives the first 50 of 51 entries and says there are 51"
- AC-20 — "marks a second review of the same visit as made after the residue was shown"; "does not take a review with no method as having shown the residue"
- AC-7, AC-8 — "fails a review phase that needs a method when the record states none"
- AC-9 — "passes it on a review by the session that wrote the work, stating the caveat"
- AC-10 — "refuses that review where the loop refuses a caveat"; "passes a review by a separate session where the loop refuses a caveat"
- AC-1, AC-3 — an edited row: "does not count a row whose method was changed in the database"; "does not count a row given a method in the database that its event does not have"
- AC-13, AC-21 — "shows a separate review’s method and that it came before the residue"; "goes by the latest review, and says which came after the residue"
- AC-14 — "says a review by the session that wrote the work is the weaker kind"
- AC-15 — "renders as it always did when no record states a method"
- AC-26 — "says only how a record of another kind was made"

The reviewer's instructions (`packages/core/src/engine/instructions.test.ts`):

- AC-16 — "hold no waiver, no caveat and no earlier review of the run"

The tool, over the protocol (`apps/mcp/src/evidence_method_tool.test.ts`):

- AC-5 — "offers the method as one of two words"; "refuses a method that is neither word, and records nothing"
- AC-1, AC-6, AC-18 — "records a review by a separate session and answers with what the checks left aside"
- AC-2, AC-3, AC-6, AC-17 — "says a review by the session that wrote the work carries a caveat, and lists it for the next review"
- AC-4 — "answers a record with no method as it always did"
- AC-7, AC-8 — "leaves the phase unpassed until a record states its method"

The command (`apps/cli/src/cli_evidence_method.test.ts`):

- AC-1, AC-18 — "records a review by a separate session and prints what the checks left aside"
- AC-2, AC-6 — "records a review by the session that wrote the work, saying it carries a caveat"
- AC-5 — "refuses a method that is neither word, naming the two, and records nothing"
- AC-4 — "prints what it always did for a record with no method"
- AC-27 — "names the option in the command’s usage"

The shipped flows, each of feature, bug, migration, security and tech-debt (`packages/harness/src/flows_review_method.test.ts`):

- AC-12 — "counts a review only when the record says how it was made"
- AC-28 — "tells the reviewing session to state the method, and what each one means"
- AC-13, AC-14, AC-21 — "has a report that marks a review by the authoring session and shows each record’s method"

## End to end

None as a test: a run of a shipped flow through a harness, with a review recorded by a second session, is tried by hand in the verification phase. AC-27, the guide's words, has one test of the command's usage line here and is otherwise read in that phase.

## What the first run showed

Before any of the feature was written, the new tests failed; see the `test-run` evidence of this phase for the counts and the first messages.

## Second visit: four tests of mine were wrong

The build phase found four tests in `packages/core/src/engine/evidence_method.test.ts` that could not pass against any correct build, and sent the run back here; the code was not bent to them.

- "is refused when no run is live" expected the code `E_NOT_ACTIVE`. With no run at all the engine has always answered `E_NOT_FOUND`; `E_NOT_ACTIVE` is for a run that is paused or ended. The test now expects `E_NOT_FOUND` and is renamed to say what it tries.
- Three tests recorded a person's waiver of scope `everywhere` with the call an agent uses, which refuses that scope. They now use the call a person's command uses.
- Four assertions read `results` off the answer of an advance without first telling apart the answer that has none, which the type checker refuses. They now go through one helper that does.

The plan was also corrected in this visit: the shipped loops, skills and reports are generated, so unit U-5 now owns the three scripts that generate them as well as the files they write.

## Third visit: the existing flow tests record a review the old way

The whole suite, run after the build, failed in 23 existing tests of `packages/harness/src/flows.test.ts`. Each takes a shipped flow through its code review and records the review with no method, which AC-12 now makes those flows refuse: "1 did not say how it was made". The tests were right for the old rule and are wrong for the new one, so the eleven places that record a review now state `separate`, as the review skills tell a session to. Nothing else in them changed. That a flow refuses a review without a method is tested in `packages/harness/src/flows_review_method.test.ts` and, through the tool, in `apps/mcp/src/evidence_method_tool.test.ts`.

## Fourth visit: the code review's findings

The review's verdict was "changes" on R-1 and R-2. Tests added, all in the Integration group above:

- R-1, AC-17 `packages/core/src/engine/evidence_method.test.ts` — "loses its control characters and stays on one line"; "keeps a gate’s name on one line too"
- R-2, AC-13, AC-14, AC-21 `packages/core/src/engine/evidence_method.test.ts` — "says what the ledger says of a review whose row was edited in the database"; "gives no method to a record whose row was given one the ledger does not have"
- R-8, AC-17 `apps/cli/src/cli_evidence_method.test.ts` — "prints a waiver that set a finding aside, with its gate, scope and reason". This one passes against the code as it was: it covers a path that had no test, and finds no fault.

R-3 to R-7 need no test: each is left, with the reason, under "Review of inputs" in plan.md.
