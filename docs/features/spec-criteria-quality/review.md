# A specification is held to the quality of its acceptance criteria — code review

## Scope

The working-tree diff of branch `run/spec-quality` against 7e9fca2, read line
by line: `packages/harness/flows/shared/gates/criteria-verifiable.mjs` (new),
`packages/harness/scripts/flows/feature-specs.cjs`,
`packages/harness/scripts/flows/lib.cjs`, the regenerated
`packages/harness/flows/feature/loops/feature.json` and
`packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, the
tests `packages/harness/src/gate_criteria_verifiable.test.ts` (new),
`packages/harness/src/flows.test.ts`, `packages/harness/src/flows_trace.test.ts`,
the two new cases in `packages/harness/fixtures/false-blocks/`, and
`docs/ARCHITECTURE.md`. Reviewed against spec.md, plan.md and
architecture.md.

This review was written by the session that wrote the code, which is a weaker
check than a reader who did not.

Beyond reading, the gate was run with the loop file's own lists over the nine
existing specifications in `docs/features/`: of 198 criteria, none uses a word
of taste; two use a claim word ("always" in decision-memory-decay AC-6,
"never" in driver-stall-recovery AC-12), and both describe behaviour a test
would verify, so neither would be refused unless verified by hand.

Pass by pass: every criterion AC-1 to AC-15 has code that delivers it and a
test that fails if it is removed (pass 1). Empty section, missing file, 200
and 201 criteria, capitals, quoted words and words inside words are handled
and tested (pass 2). The gate opens nothing it must release, writes nothing,
and returns every failure as a refusal with what to do (pass 5). It calls
`readDoc`, `sectionBody`, `withoutCode`, `hasWord` and `notApplicable` rather
than writing them again (pass 6). Its file and its test sit and are named as
their neighbours are (pass 7). It reads one file once and loops over at most
200 criteria against lists of under thirty words (pass 9). It adds no
comments, no debugging output and no unused export (pass 10).

## Findings

| ID  | Severity | Where                                                                      | Problem                                                                                                                                                                                                                                                                                     | Recommendation                                                                                                                           |
| --- | -------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | Minor    | `packages/harness/src/flows_trace.test.ts:350`                             | The test that the skill names every listed word checks each word as a substring of the whole skill. Short words such as "none", "safe" and "review" appear elsewhere in it, so removing them from the rule's sentence would not fail the test.                                              | Check for each list's joined sentence (`words.join(', ')`) instead of each word on its own.                                              |
| R-2 | Minor    | `packages/harness/flows/shared/gates/criteria-verifiable.mjs:20-29`        | The fallbacks for options a person edited badly (a list that is not an array, a `max` that is not a positive whole number, no `kinds`) have no test. The options are written by the generator and pinned by the trace test, so a run reaches these only after a hand edit of the loop file. | Add one test each for a missing list and a malformed `max` when the gate is next changed.                                                |
| R-3 | Minor    | `criteria-verifiable.mjs:146-150`, `feature-specs.cjs` (`VERIFIED_BY_ANY`) | The sentence that lists the three forms ("Verified by test:", … or …) is built in two places. The kinds themselves have one source; only the wording is repeated, because the gate cannot import the scripts.                                                                               | Leave it; the trace test fails if the kinds drift apart.                                                                                 |
| R-4 | Minor    | `feature-specs.cjs` (`TASTE_WORDS`)                                        | "clear", "clean", "simple" and "slow" are also verbs or names ("clear the cache", "Simple mode"), and would be refused in such a criterion unless quoted. Measured: none of the 198 existing criteria hits one.                                                                             | Leave the list as the spec gives it; add a false-block case when a real one is met, and measure with the tune loop before changing it.   |
| R-5 | Minor    | `criteria-verifiable.mjs:64`                                               | Lines after a criterion's verification line, up to the next criterion, are not read, so a word of taste written below the verification is not seen.                                                                                                                                         | Leave it: the spec judges a criterion's text, which ends where its verification begins; the skill's template puts the verification last. |

No Critical or Important finding.

## Verdict

approve: every criterion is delivered and tested, and the five findings are
Minor.
