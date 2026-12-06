# A code review asks first whether the change does what was asked — code review

## Scope

The working-tree diff of `run/review-passes` against `origin/develop` (9c7d955): `packages/harness/flows/shared/gates/spec-compliance.mjs` (new), `scripts/flows/feature-specs.cjs`, `lib.cjs`, `bug-migration-debt.cjs`, `security.cjs`, the eight generated loop and skill files of the feature, bug, migration and tech-debt flows, `docs/ARCHITECTURE.md`, the two false-block fixtures, and the tests in `gate_spec_compliance.test.ts`, `flows_trace.test.ts` and `flows.test.ts`. Reviewed against `spec.md`, `plan.md` and `architecture.md`.

The same session wrote this code and this review. It is not the independent review the phase asks for: read it as the author checking their own work, and weigh it less than a review by someone who did not build it.

## Spec compliance

- AC-1 met — `feature-specs.cjs` `reviewSpec(true)` steps 1 and 4 ("Stage 1, spec compliance", "Stage 2, code quality"); the four generated review skills hold both in that order; `flows_trace.test.ts` "is shown to the agent in the %s flow’s review skill" passes for all four flows.
- AC-2 met — `reviewSpec(true)` step 3 writes "Not reviewed" and sets `changes` when a criterion is not met; the same trace test checks "Not reviewed" and a `not met … changes` line.
- AC-3 met — the staged template's "Spec compliance" holds a `met` line and a `not met` line; the trace test checks `- AC-1 met — ` / `- B-1 met — ` and `- AC-2 not met — ` / `- B-2 not met — `.
- AC-4 met — `spec-compliance.mjs` returns `has no "<section>" section` for either missing section, and `reviewLoop`'s `doc-complete` now names both; gate tests "a review with no … section" pass.
- AC-5 met — the `not answered` problem in the gate's loop over `wanted`; gate test "a criterion named on no line" checks the exact text.
- AC-6 met — `answers.get(id) === null` gives `has no answer: write "met" or "not met"`; gate tests "named with no answer" and "only holds "met" inside it" pass.
- AC-7 met — `is not met: the work goes back to meet it`; gate tests and the engine test "a review that leaves a criterion unanswered or unmet does not pass" pass.
- AC-8 met — the loop over `answers.keys()` against `known`; gate test "an id the source does not hold".
- AC-9 met — `skipped()` checked only when `allMet`; gate test "code quality skipped when every criterion is met" (exact message) and the engine test "cannot skip code quality".
- AC-10 met — every problem is pushed to one list and joined into one message; gate test "every refused criterion in the one refusal".
- AC-11 met — `readDoc` for the source and the review; gate tests for each missing file check the exact message.
- AC-12 met — `wanted.length > max`; gate tests at 200 (passes) and 201 (refused naming 200).
- AC-13 met — the pass message with the count; gate tests at 1, 2 and 200 criteria, and both false-block fixtures pass.
- AC-14 met — `ANSWER` is case-insensitive with letter-or-digit guards on both sides and reads table rows; gate tests for `Met`, `MET`, `Not met` rows and `unmet`/`metadata`.
- AC-15 met — `answersIn` keeps `not met` once seen; gate test "a met line and a not met line".
- AC-16 met — `wanted.length === 0` passes with "has no AC criteria"; gate test "when the source holds no criteria".
- AC-17 met — the gate is named only by `reviewLoop`, called by the four flows; trace test "by no other phase of any flow" passes; `security.cjs` takes `SINGLE_STAGE_REVIEW`, and "leaves the security flow’s review of its fixes in one stage" passes (it failed without the change).
- AC-18 met — every review in `flows.test.ts` now uses `reviewed(ids)`; the whole suite passed (3,431 tests, run-tests evidence).

## Code quality

Passes 2 to 10 were done on the code this work added.

- Edges: an `ids` option that is not a plain name is refused before it reaches a pattern; empty and missing options fall back to the defaults; a source with no criteria passes, as the spec says.
- Repetition: the gate's defaults repeat the three constants of `feature-specs.cjs`; the gate is copied into projects and cannot import them, as `criteria-verifiable.mjs` does with its own section name. The loop file always passes the options. Not a finding.
- Placement: the gate sits beside its siblings; the review skill builder sits where the skill was.
- Strength of the tests: the gate's messages are compared exactly in nine tests; the security test was run against the old `security.cjs` and failed.
- What is left behind: nothing on this second visit. The two test files are formatted (R-1) and the guide has its paragraph (R-2); `pnpm verify` exits 0 with all 27 tasks.
- Second visit: the diff since the first visit is the formatting of `gate_spec_compliance.test.ts` and `flows_trace.test.ts` (no test changed meaning; 50 pass), the paragraph in `docs/GUIDE.md` after the spec phase's (checked against the gate: the four flows, the id kinds and files, "Not reviewed" and the refusals are as the gate does them), and the plan's tasks T-22 and T-23.

## Findings

| ID  | Severity  | Where                                                                                           | Problem                                                                                                                                                                                                                                   | Recommendation                                                                             |
| --- | --------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| R-1 | Important | `packages/harness/src/gate_spec_compliance.test.ts`, `packages/harness/src/flows_trace.test.ts` | `prettier --check` fails on both files, so `pnpm verify` does not exit 0. They were formatted in the run-tests phase, where tests are protected, and had to be put back.                                                                  | Fixed on the second visit: both formatted in the tests phase; `prettier --check` is clean. |
| R-2 | Important | `docs/GUIDE.md:887`                                                                             | The guide describes the gates of the feature spec phase but not that the review of four flows now refuses a review criterion by criterion and when code quality is skipped. A person whose run is refused there has no paragraph to read. | Fixed on the second visit: the paragraph is at `docs/GUIDE.md:901`.                        |

## Verdict

approve: every criterion is met, and both findings of the first visit are fixed, so no Critical or Important finding is open.
