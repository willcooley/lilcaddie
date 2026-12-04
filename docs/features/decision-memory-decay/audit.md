# Decisions fade from later runs — audit

## Traceability

"By test" under "Verified by" means the verification ran the named tests
and did not see the behaviour with the built command line, for the reason
`verification.md` gives.

| Criterion | Tasks              | Tests                                                                             | Verified by                                                                               | Met? |
| --------- | ------------------ | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---- |
| AC-1      | T-5, T-12          | decay.test.ts; describe.test.ts                                                   | verification.md, Functional checks, row AC-1 (seen for real)                              | yes  |
| AC-2      | T-5, T-12          | decay.test.ts; describe.test.ts; cli_decay.test.ts                                | verification.md, row AC-2, AC-3, AC-15 (by test)                                          | yes  |
| AC-3      | T-5, T-10, T-11    | decay.test.ts; describe.test.ts; hooks.test.ts; server.test.ts; cli_decay.test.ts | verification.md, row AC-2, AC-3, AC-15 (by test)                                          | yes  |
| AC-4      | T-1, T-3, T-4, T-9 | project.test.ts; describe.test.ts                                                 | verification.md, row AC-4, AC-5, AC-6 (by test)                                           | yes  |
| AC-5      | T-1, T-5           | decay.test.ts; project.test.ts; describe.test.ts                                  | verification.md, row AC-4, AC-5, AC-6 (by test)                                           | yes  |
| AC-6      | T-1, T-5           | decay.test.ts; project.test.ts; describe.test.ts                                  | verification.md, row AC-4, AC-5, AC-6 (by test)                                           | yes  |
| AC-7      | T-2                | project.test.ts                                                                   | verification.md, row AC-7 (by test)                                                       | yes  |
| AC-8      | T-6                | decay.test.ts; describe.test.ts                                                   | verification.md, row AC-8, AC-9, AC-13 (by test)                                          | yes  |
| AC-9      | T-6                | decay.test.ts                                                                     | verification.md, row AC-8, AC-9, AC-13 (by test)                                          | yes  |
| AC-10     | T-14, T-25         | briefing.test.ts                                                                  | verification.md, row AC-10 (by test)                                                      | yes  |
| AC-11     | T-12               | describe.test.ts; cli_decay.test.ts                                               | verification.md, row AC-11 (seen for real, before fading; after it by test)               | yes  |
| AC-12     | T-12               | describe.test.ts; cli_decay.test.ts                                               | verification.md, row AC-12 (seen for real, before fading; after it by test)               | yes  |
| AC-13     | T-11, T-25         | describe.test.ts                                                                  | verification.md, row AC-8, AC-9, AC-13 (by test)                                          | yes  |
| AC-14     | T-7                | decay.test.ts; describe.test.ts                                                   | verification.md, row AC-14, AC-16 (by test)                                               | yes  |
| AC-15     | T-13, T-16 to T-19 | describe.test.ts; hooks.test.ts; server.test.ts; cli_decay.test.ts                | verification.md, rows AC-15 (nothing left, seen for real) and AC-2, AC-3, AC-15 (by test) | yes  |
| AC-16     | T-7, T-25          | describe.test.ts                                                                  | verification.md, row AC-14, AC-16 (by test)                                               | yes  |

## Deviations

- The faded state was not seen with the built command line, nor in a live
  session of any harness: a run in a throwaway repository cannot be ended
  without a person's `lilcaddie trust`. Thirteen criteria are verified by
  tests alone. `verification.md` says which, and how a person can see it.
- `architecture.md`, Data flow step 3, says each list goes through
  `engine.stillShown`. After R-1 the lists of a status go through it in one
  call, and those of a briefing in one call, so that the runs are read once;
  the document describes the first build.
- `architecture.md` names `packages/core/src/memory/memory.test.ts` as the
  file `decay.test.ts` is modelled on. No such file exists; the test was
  written after the engine's tests.
- `decay.ts` exports two names the plan did not list: `newestRuns` (the
  query, apart from the pure rule, so that the rule takes rows) and
  `isFromAnotherRun` (used by the rule and by `Engine.stillShown`).
- The setting's schema is a union whose members each carry the message
  naming what is accepted, since the settings' JSON schema is generated
  from it and a custom check cannot be expressed there.
- With the number at 0, a decision from another run is set aside whatever
  its scope; above 0 only a decision in a loop's scope can be, since the
  count is of that loop's runs. A run's decisions are always written in
  their loop's scope.
- One test was wrong and was corrected on a second visit to the tests
  phase: the command line prints its own command where the status names a
  tool. The evidence record of that visit (#4) says two tests failed before
  the build; one did.
- The guide first named `lilcaddie memory write`; the command is
  `lilcaddie memory add`, corrected in the verification phase.
- R-1 (Important): resolved by T-25. R-2 (Important): resolved by T-26.
  R-3 (Important): resolved by T-27. R-4 (Minor): resolved, the roadmap's
  row says what was tried and what was not.
- SEC-1 (Low): accepted and documented in the guide.
- F-4 and F-5 of the plan audit: a test that a decision left out is not
  recorded as shown exists (`hooks.test.ts`); the guide and the roadmap say
  that the 200 runs are shared by every loop.

## Verdict

pass: every criterion has a task, a test and a verification row, and every Important finding of the review is resolved; what was verified by tests alone is named.
