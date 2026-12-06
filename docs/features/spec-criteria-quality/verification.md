# A specification is held to the quality of its acceptance criteria — verification

## Functional checks

Done as a project meets the feature: the feature flow was installed from the
built `@lilcaddie/harness` package (`installFlow`, as `lilcaddie flow install`
calls it) into a new empty folder, and the gate file and loop file it wrote
into that folder's `.lilcaddie/` were run on hand-written specifications, one
for each criterion. The script is
`C:\Temp\claude\s\519278498150\scratchpad\verify-installed.mjs`; its output is
recorded as evidence.

| Criterion | What I did                                                                                                                                                          | What happened                                                                                                                                 | Result |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Installed the flow; read the installed loop file's `spec` phase; ran its gate on each specification below                                                           | The gate file is installed; the `spec` phase names `doc-complete, criteria-verifiable`; every criterion in each file was judged               | pass   |
| AC-2      | A criterion saying "be user-friendly", verified by test                                                                                                             | Refused: `AC-1 says "user-friendly", a word of taste: …`                                                                                      | pass   |
| AC-3      | A criterion with no line under it                                                                                                                                   | Refused: `AC-1 has no verification: add a line under it that begins "Verified by test:", …`                                                   | pass   |
| AC-4      | `Verified by demo: show it.`                                                                                                                                        | Refused: `AC-1 is verified by "demo", which is not a kind: begin the line "Verified by test:", "Verified by command:" or "Verified by hand:"` | pass   |
| AC-5      | `Verified by hand:` with nothing after                                                                                                                              | Refused: `AC-1 has a verification nobody can carry out: nothing follows its kind. …`                                                          | pass   |
| AC-6      | `Verified by hand: TBD`                                                                                                                                             | Refused: `AC-1 has a verification nobody can carry out: "tbd" names nothing to run or do. …`                                                  | pass   |
| AC-7      | "stay consistent", verified by hand                                                                                                                                 | Refused: `AC-1 claims "consistent" and is verified by hand: a person looking cannot prove it. …`                                              | pass   |
| AC-8      | Two weak criteria in one file ("robust"; no verification)                                                                                                           | One refusal naming both: `AC-1 says "robust" …; AC-2 has no verification …`                                                                   | pass   |
| AC-9      | Two criteria, one verified by test, one by command                                                                                                                  | Passed: `2 acceptance criteria, each one verifiable.`                                                                                         | pass   |
| AC-10     | "breakfast" (holds "fast") and, in capitals, `Fast` inside code marks                                                                                               | Passed: no word matched inside a longer word                                                                                                  | pass   |
| AC-11     | `` `Fast export` `` in code marks and `"Simple and quick"` in quotation marks                                                                                       | Passed: neither counted                                                                                                                       | pass   |
| AC-12     | Read the generated `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`                                                                          | It names the three forms, every word of taste, every claim word and every empty phrase; held by a test in `flows_trace.test.ts`               | pass   |
| AC-13     | A specification with exactly 200 criteria                                                                                                                           | Passed: `200 acceptance criteria, each one verifiable.`                                                                                       | pass   |
| AC-14     | A specification with 201 criteria                                                                                                                                   | Refused: `has 201 acceptance criteria, and at most 200 are judged. …`                                                                         | pass   |
| AC-15     | Read every other phase of the installed feature loop, and every loop of all fifteen flows (test "is named by the feature loop's spec phase, and by no other phase") | No other phase names the gate; the 966 harness tests, which drive the other flows' phases, pass                                               | pass   |

Also measured, on this repository's own nine feature specifications (198
criteria, written before the gate): none uses a word of taste; two use a claim
word and would be refused only if verified by hand. Their missing `Verified by`
lines would each be refused, as the specification intends.

Not verified: a live agent writing a specification under the new skill and
meeting the refusal in a real run. That needs the new flow installed in a
project and the owner's `lilcaddie trust`, which an agent does not run; the
engine-driven tests in `flows.test.ts` cover the same path without an agent.
One wording seen: a specification with one criterion is told "1 acceptance
criterion, each one verifiable"; correct, if a little odd.

## Visual checks

None: `has_ui` is false. The change shows only as text in a gate's refusal
and in a skill; no page of the viewer or the site changes.

## Integration tests

`pnpm verify` in the worktree: 27 of 27 tasks successful (build, typecheck,
lint, test). Tests: shared 87, core 1,203, harness 966, viewer 261, mcp 87,
cli 629, all passed, none failed. Lint: 0 warnings and 0 errors. Its final
Prettier check flagged two of this run's documents (`review.md`,
`security.md`), which were formatted; it is run again before the run ends.
