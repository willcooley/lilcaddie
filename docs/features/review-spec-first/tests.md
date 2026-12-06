# A code review asks first whether the change does what was asked — tests

## Unit

All in `packages/harness/src/gate_spec_compliance.test.ts`, which runs the gate file on a specification and a review written to a temporary folder.

- AC-13 — "when every criterion is met and code quality was reviewed" (exact pass message)
- AC-14 — "when the answers are table rows, in any case"
- AC-13 — "when a line answering one criterion also mentions another answered on its own line"
- AC-13, AC-12 — "when it holds exactly 200 criteria" (the boundary of AC-12: it passes)
- AC-13 — "with one criterion, naming it in the singular"
- AC-16 — "when the source holds no criteria, saying so"
- AC-4 — "a review with no "Code quality" section, naming it"
- AC-4 — "a review with no "Spec compliance" section, naming it"
- AC-5 — "a criterion named on no line, naming it" (exact text, and the answered criterion is not named)
- AC-6 — "a criterion named with no answer, naming it and the two answers"
- AC-7 — "a criterion not met, naming it" (and not refused for skipping code quality)
- AC-15 — "a criterion with a met line and a not met line, as not met"
- AC-7, AC-14 — "a "not met" table row, as not met"
- AC-14 — "a word that only holds "met" inside it, as no answer" (`unmet`, `metadata`)
- AC-5 — "an answer inside a code block, as no answer"
- AC-8 — "an id the source does not hold, naming it"
- AC-9 — "code quality skipped when every criterion is met" (exact message; the skipped words in lower case)
- AC-10 — "every refused criterion in the one refusal, and not the sound one between them"
- AC-12 — "201 criteria, naming the limit of 200"
- AC-11 — "a source that does not exist, naming it"
- AC-11 — "a review that does not exist, naming it"
- AC-11 — "and leaves both documents as they were written" (judging changes nothing)

Two cases of correct work the gate must not block, run by `packages/harness/src/false_blocks.test.ts`:

- AC-14 `packages/harness/fixtures/false-blocks/spec-compliance--table-row.json`
- AC-13 `packages/harness/fixtures/false-blocks/spec-compliance--second-id-on-a-line.json`

## Integration

- AC-17 `packages/harness/src/flows_trace.test.ts` — "is named by the review phase of the feature, bug, migration and debt loops, and by no other phase of any flow"
- AC-5, AC-17 `packages/harness/src/flows_trace.test.ts` — "reads the <flow> flow’s criteria from the document its other gates trace", once for each of the four flows (`spec`/`AC`, `bug`/`AC`, `scope`/`B`, `scope`/`B`; the section names, "Not reviewed" and 200)
- AC-1, AC-2, AC-3 `packages/harness/src/flows_trace.test.ts` — "is shown to the agent in the <flow> flow’s review skill: both stages in order, the line form and "Not reviewed"", once for each of the four flows
- AC-17 `packages/harness/src/flows_trace.test.ts` — "leaves the security flow’s review of its fixes in one stage" (added on the return visit; fails without T-21)
- AC-5 `packages/harness/src/flows.test.ts` — "all fifteen install side by side: they share their gates and commands" (the installed gates include the new one)
- AC-5, AC-7, AC-10 `packages/harness/src/flows.test.ts` — "a review that leaves a criterion unanswered or unmet does not pass, and each is named" (through the engine; the run stays in `review`)
- AC-9 `packages/harness/src/flows.test.ts` — "a review that meets every criterion cannot skip code quality"

## End to end

- AC-18 `packages/harness/src/flows.test.ts` — the drives of the feature, bug and migration flows from start to end, and the return-visit, user-interface, security and accessibility tests, and the bug flow's second review in "a review that asks for a missing test can be satisfied" (missed on the first visit, fixed on the return), now write every `review.md` in the new form with the helper `reviewed(ids)`. They pass today, on the old gates, and must still pass once the new gate is on the review phase. The tech-debt flow's review is built by the same code as the migration flow's and is held by the AC-17 trace test.

## The failing run

`npx vitest run src/gate_spec_compliance.test.ts src/flows_trace.test.ts src/false_blocks.test.ts src/flows.test.ts` in `packages/harness`: 37 failed, 166 passed. Every one of the 37 is a test above; the gate file does not exist and the flows do not name it yet. The 166 that pass include every drive, with its review already in the new form.

## The return visit

The build phase found one review in `flows.test.ts` still in the old form, and that the security flow's review would change. On the return to this phase the review was written in the new form and a test was added that holds the security review to one stage. That test failed with `security.cjs` as it was on develop (1 failed, 27 skipped) and passes with the change. The whole run of the four files: 204 passed. The check that tests fail first does not apply on this visit, because the code already exists.

On the second return, after the code review: R-1, the two test files above were formatted with Prettier; no test changed its meaning, and both files pass (50 tests).
