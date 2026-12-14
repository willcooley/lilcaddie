# Finding waivers — audit

## Traceability

In the Tests column `loop` is `packages/core/src/loop/waivers.test.ts`, `gates` is `packages/core/src/loop/gates_waivers.test.ts`, `policy` is `packages/core/src/loop/policy.test.ts`, `engine` is `packages/core/src/engine/waivers.test.ts`, `tool` is `apps/mcp/src/waiver_tool.test.ts`, `server` is `apps/mcp/src/server.test.ts`, `cli` is `apps/cli/src/cli_waiver.test.ts` and `hook` is `packages/harness/src/hooks_quick.test.ts`; up to two tests are named for a criterion and `tests.md` lists them all. In the last column "tried" means the row of `verification.md` was done by hand through the built engine, and "test" means it rests on the tests named there, because the criterion is something only a person can trigger and the engine refused it to this session.

| Criterion | Tasks                                                                                          | Tests                                                                                                                                          | Verified by                       | Met? |
| --------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---- |
| AC-1      | T-1, T-3, T-5, T-7, T-8, T-9, T-11, T-14, T-30, T-49, T-56, T-57, T-58, T-59                   | loop "lets a one-finding waiver cover the finding with its rule, f…"; gates "passes when every finding is covered, saying how many were s…"    | verification.md, row AC-1, tried  | yes  |
| AC-2      | T-12, T-14                                                                                     | gates "passes when every finding is covered, saying how many were s…"                                                                          | verification.md, row AC-2, tried  | yes  |
| AC-3      | T-5, T-7, T-10, T-11, T-13, T-14, T-57, T-59                                                   | loop "leaves a finding no waiver covers"; gates "fails on a finding no waiver covers, naming it apart from th…"                                | verification.md, row AC-3, tried  | yes  |
| AC-4      | T-15, T-16, T-17, T-18, T-19, T-29, T-33, T-34, T-35, T-37, T-38, T-40, T-41, T-49, T-52, T-53 | server "offers thirty-one tools, each with a description and a schema"; engine "is kept with its gate, scope, reason, who recorded it, when …" | verification.md, row AC-4, tried  | yes  |
| AC-5      | T-4, T-7, T-19, T-35, T-38                                                                     | loop "lets a one-file waiver cover every finding in that file"; engine "is kept with its gate, scope, reason, who recorded it, when …"         | verification.md, row AC-5, tried  | yes  |
| AC-6      | T-22, T-35, T-38, T-40                                                                         | engine "is refused for the scope "; tool "records a one-file waiver as an agent’s, waiting for a person"                                       | verification.md, row AC-6, tried  | yes  |
| AC-7      | T-27, T-30, T-35, T-58, T-59                                                                   | hook "adds nothing about a finding the agent has waived in this run"; engine "lets the gate pass on the finding it covers, and holds the r…"   | verification.md, row AC-7, tried  | yes  |
| AC-8      | T-31, T-32, T-36                                                                               | policy "holds a run at its end while an agent’s waivers wait for a p…"; engine "holds the run at its end while it is unconfirmed, naming it"   | verification.md, row AC-8, tried  | yes  |
| AC-9      | T-26, T-33, T-35, T-43, T-47, T-55                                                             | engine "counts in every run once a person has confirmed it"; cli "confirms an agent’s waiver, which is then in force"                          | verification.md, row AC-9, test   | yes  |
| AC-10     | T-26, T-35, T-43, T-47, T-55                                                                   | engine "no longer lets the gate pass once a person has refused it"; cli "confirms an agent’s waiver, which is then in force"                   | verification.md, row AC-10, test  | yes  |
| AC-11     | T-2, T-4, T-7, T-25, T-33, T-35, T-42, T-46, T-47, T-48, T-49, T-50, T-51                      | loop "are listed narrowest first"; engine "records a waiver of any scope, in force at once, with no run"                                       | verification.md, row AC-11, test  | yes  |
| AC-12     | T-26, T-35, T-43, T-47, T-55                                                                   | engine "revokes a waiver in force, which then shows as revoked"; cli "confirms an agent’s waiver, which is then in force"                      | verification.md, row AC-12, test  | yes  |
| AC-13     | T-47                                                                                           | engine "is refused recording a person’s waiver, and nothing is kept"; cli "is refused from inside an agent process, and keeps nothing"         | verification.md, row AC-13, tried | yes  |
| AC-14     | T-23, T-35                                                                                     | engine "is accepted with a reason of exactly 20 characters"; cli "records a path waiver that is in force at once"                              | verification.md, row AC-14, tried | yes  |
| AC-15     | T-23, T-35                                                                                     | engine "is accepted with a reason of exactly 500 characters"                                                                                   | verification.md, row AC-15, tried | yes  |
| AC-16     | T-24, T-35                                                                                     | engine "is accepted as the twentieth of its run"                                                                                               | verification.md, row AC-16, test  | yes  |
| AC-17     | T-6, T-7, T-21, T-35                                                                           | loop "is true for a grep gate that wants its pattern absent"; engine "is refused for a gate that is not in the run’s phase, naming…"           | verification.md, row AC-17, tried | yes  |
| AC-18     | T-20, T-35                                                                                     | engine "is refused when no run is live, and nothing is kept"; tool "records a one-file waiver as an agent’s, waiting for a person"             | verification.md, row AC-18, tried | yes  |
| AC-19     | T-5, T-7                                                                                       | loop "counts the narrowest waiver when several cover one finding"                                                                              | verification.md, row AC-19, test  | yes  |
| AC-20     | T-17, T-28, T-33, T-35, T-39, T-40, T-44, T-45, T-47, T-53, T-54                               | server "offers thirty-one tools, each with a description and a schema"; engine "shows each waiver’s gate, scope, reason, who, when and state…" | verification.md, row AC-20, tried | yes  |
| AC-21     | T-28, T-35, T-44, T-47                                                                         | engine "marks a waiver in force that covered nothing the last time i…"; cli "says that no waiver is recorded when there is none"               | verification.md, row AC-21, test  | yes  |
| AC-22     | T-3, T-7                                                                                       | loop "lets a one-finding waiver cover the finding with its rule, f…"                                                                           | verification.md, row AC-22, tried | yes  |

AC-8 is met more strictly than it is written: the run is not completed, and it is also not moved to its next phase, while a waiver an agent recorded waits for a person.

## Deviations

From the plan and the architecture:

- **D-4 changed** after the code review (R-1). The architecture held a run for its unconfirmed waivers only at its end. It is now held at the first phase whose gates pass, so that a person's refusal makes the gate fail before the run moves past it. Recorded as decision `d_mxkryzvw8f6106`; `architecture.md` and the guide say the new rule.
- **D-7 changed** during the build: quick checks after an edit apply the run's waivers (U-7), so an agent is not told again about a finding it has waived. `lilcaddie ci` still applies none.
- The waiver id prefix is `v`, not `w` as first planned: `w` is taken by work items (T-15).
- No `E_NO_RUN` code exists; a waiver asked for with no live run is refused with `E_NOT_ACTIVE`.
- `WAIVER_SCOPES` lives in `store/schema.ts` and is re-exported by `loop/waivers.ts`, because the migration generator could not resolve an import from the loop folder.
- The work went back to the tests phase three times: once on purpose, to correct two tests that were wrong after the build (the count of tools, and the JSON shape of `lilcaddie waivers`); once to add tests for quick checks; once after the review asked for changes.
- Subagents were not used: every unit was built by one session, so no unit was built by a session restricted to its files.

Not built, and said in the guide: the scanner gate is not waivable; a bundle does not carry waivers to another store; an agent can waive only a grep gate's findings (a custom gate's findings only by a person).

Not tried: a real harness session calling `waiver_record`; a person typing `lilcaddie waive` and `lilcaddie waiver` at a terminal (the tests act as a person); a store written by this build read by an older build.

Review findings (`review.md`):

- R-1 (was Important): fixed, with two tests. See D-4 above.
- R-2: fixed, with a test: a person's waiver for a gate id that no loop has is refused.
- R-3: fixed: path patterns are compiled once for a judging. Not measured.
- R-4: fixed: the comment on `findings` says the list must hold every reason the gate failed.
- R-5, R-6: left, and said in the guide (a bundle does not check the signature of a waiver's recording; a waiver names its gate by id alone).
- R-7: left: the tool's fields are written beside the engine's schema, which parses the input again.
- R-8: left: a person's waiver for a gate that reports no findings covers nothing and is listed as unused.
- R-9: left, not this change's code: three tests time out under load (`hook_server.test.ts:168`, `applications.test.ts:188`, `live_runs.test.ts:328`); each passes alone.

The review was made by the session that wrote the code, on both visits.

Security findings (`security.md`): SEC-1 (Medium) is R-1, fixed. SEC-2 and SEC-3 (Low) are R-5 and R-6, open and accepted.

## Verdict

pass: every criterion has a task, a test and a verification, and the one Important review finding is fixed with tests.
