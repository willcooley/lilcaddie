# Clarifying the specification as a step of the feature flow — plan audit

This audit was written in the same session that wrote the plan, so it is not an independent reading.

## Spec coverage

| Criterion | Tasks               | Covered? |
| --------- | ------------------- | -------- |
| AC-1      | T-1, T-8, T-9, T-17 | yes      |
| AC-2      | T-1, T-8, T-20      | yes      |
| AC-3      | T-2, T-7, T-9       | yes      |
| AC-4      | T-2                 | yes      |
| AC-5      | T-10                | yes      |
| AC-6      | T-11                | yes      |
| AC-7      | T-11                | yes      |
| AC-8      | T-11                | yes      |
| AC-9      | T-12                | yes      |
| AC-10     | T-12                | yes      |
| AC-11     | T-12                | yes      |
| AC-12     | T-13                | yes      |
| AC-13     | T-13                | yes      |
| AC-14     | T-13                | yes      |
| AC-15     | T-3                 | yes      |
| AC-16     | T-10                | yes      |
| AC-17     | T-4, T-10           | yes      |
| AC-18     | T-5, T-14           | yes      |
| AC-19     | T-5, T-14           | yes      |
| AC-20     | T-15, T-18, T-19    | yes      |
| AC-21     | T-6, T-8            | yes      |
| AC-22     | T-16                | yes      |

Every risk in impact.md has a task or is left to the tests phase, except the one the plan itself says no gate can cover, which T-17 states in the guide.

## Architecture conformance

All tasks conform. T-1 to T-6 build the one new component at the path "File placement" gives, which names `ids-traced.mjs` as the file it copies. T-7 matches D-2, T-9 and T-13 match D-3, T-5 and T-14 match D-4. The plan keeps the `[NEEDS CLARIFICATION]` marker rule only by replacing the three-marker limit in T-11; D-5 says the marker and its refusal stay, and T-11 does not remove the rule against leaving a marker, so the two agree.

"Data flow" step 5 names where the file enters the gate and what bounds the read; step 6 names where the `categories` option is checked. No step has a caller to judge.

## Findings

| ID  | Severity | Where                              | Problem                                                                                                                                                                                                                                      | Recommendation                                                                                                                      |
| --- | -------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md T-6                        | AC-21 is delivered by T-8, which puts the gate on the `spec` phase alone. T-6 calls `notApplicable`, which does nothing unless the gate is given an `unlessSet` option, and no task gives it one. As written T-6 adds a call with no effect. | When building, keep T-6 to the one call for consistency with `doc-complete.mjs`, and write no test that claims it changes anything. |
| F-2 | Minor    | spec.md AC-7                       | "The three that most change scope, security, privacy or what a person sees" is a judgement by the agent. No test can decide whether the right three were chosen.                                                                             | The tests phase checks that the generated skill states the order; say in tests.md that the choice itself is not tested.             |
| F-3 | Minor    | spec.md AC-12, AC-13; plan.md T-13 | The date of an answer and the criterion ids beside it are told to the agent and checked by no gate. A record without them would pass.                                                                                                        | Accept for now; say so in tests.md. A later change could have the gate require them.                                                |
| F-4 | Minor    | plan.md T-16                       | "Only these three files changed" is checked by eye, not by `flows:check`, which only says the committed files match the scripts.                                                                                                             | In the build phase, confirm with `git status` after generating.                                                                     |

## Verdict

pass: no Critical or Important finding is open; the four Minor findings are notes for the tests and build phases.
