# Review findings keep their ids — plan audit

## Spec coverage

| Criterion | Tasks                 | Covered? |
| --------- | --------------------- | -------- |
| AC-1      | T-1, T-2, T-4, T-14   | yes      |
| AC-2      | T-1, T-4, T-20        | yes      |
| AC-3      | T-4                   | yes      |
| AC-4      | T-5                   | yes      |
| AC-5      | T-15                  | yes      |
| AC-6      | T-2, T-16             | yes      |
| AC-7      | T-4                   | yes      |
| AC-8      | T-6, T-18             | yes      |
| AC-9      | T-7, T-17             | yes      |
| AC-10     | T-7, T-18             | yes      |
| AC-11     | T-18                  | yes      |
| AC-12     | T-18, T-22            | yes      |
| AC-13     | T-17                  | yes      |
| AC-14     | T-17                  | yes      |
| AC-15     | T-19                  | yes      |
| AC-16     | T-19                  | yes      |
| AC-17     | T-6, T-19             | yes      |
| AC-18     | T-6                   | yes      |
| AC-19     | T-8, T-9, T-10        | yes      |
| AC-20     | T-2, T-9              | yes      |
| AC-21     | T-12, T-23            | yes      |
| AC-22     | T-12, T-23            | yes      |
| AC-23     | T-3                   | yes      |
| AC-24     | T-21, T-24            | yes      |
| AC-25     | T-5                   | yes      |
| AC-26     | T-11                  | yes      |
| AC-27     | T-13, T-22, T-25–T-29 | yes      |

Every criterion has at least one task. AC-7 is covered by one clause of T-4 only; see F-2.

## Architecture conformance

All tasks conform. U-1's tasks fall in the files the Components list gives the engine: the schema (T-1, T-2) in `kept_review.ts`, the gate's return and context (T-3, T-7) in `gates.ts`, the event (T-4) in `advance.ts`, the reading (T-5, T-6, T-11, T-12) in `review_findings.ts`, the views (T-8 to T-10, T-12) in `context.ts`, `status.ts`, `describe.ts`, `instructions.ts` and `run_artifacts.ts`. U-2's fall in the gate script and the generator. D-2 and D-3 are T-4 and T-5; D-4 is T-5; D-5 and D-6 are T-6; D-7 and D-8 are T-20; D-9 is T-7; D-10 is T-10 and T-22; D-11 is T-14. No file is owned by two units, and the three files the plan creates are placed in the architecture. Test files are not in a unit's `Files:` line; the tests phase creates them, as in the earlier runs.

## Findings

| ID  | Severity  | Where                                    | Problem                                                                                                                                                                                                                                          | Recommendation                                                                                                                                                           |
| --- | --------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F-1 | Important | architecture.md data flow step 2; T-14   | The architecture fails the gate on a row whose severity is not one of the three words; the specification defines a finding as having one of them and says nothing of a row that does not. No task names the case.                                | Build it as the architecture has it (fail, naming the row), give it a test, and record it in the audit as behaviour beyond the specification.                            |
| F-2 | Minor     | T-4; spec.md AC-7                        | "A caller who may not advance is refused and nothing is kept" is existing behaviour of a judging; the plan adds no code for it, only the placing of the write inside the judging's transaction.                                                  | A test must show it for the new field: a refused advance leaves no kept review.                                                                                          |
| F-3 | Minor     | T-10, T-22; architecture.md D-10         | Text from an earlier review document is printed into the instructions of the next reviewer. It is another session's words reaching a model.                                                                                                      | Keep it inside a tag that carries the fingerprint, as D-10 says; the security review reads the template.                                                                 |
| F-4 | Minor     | T-11; AC-26                              | The reading stops at 5,000 events. A run with more would lose its oldest visits without saying so.                                                                                                                                               | Read the newest events when over the limit, or say in the status that earlier findings may be missing; a run that long is past its evaluation budget of 150 long before. |
| F-5 | Minor     | T-12; plan.md "Review of inputs" (AC-21) | "Sent back" is read as "the visit's last kept review did not approve". A visit ended by a person's reject or an abort with an approving document is then not listed, and one whose review said `changes` but was approved by a person is listed. | Accepted: the report states what the review said. Say so in the guide.                                                                                                   |
| F-6 | Minor     | T-24                                     | One task names sixteen generated files.                                                                                                                                                                                                          | Accepted: they are one command's output and cannot be built apart.                                                                                                       |
| F-7 | Minor     | T-18, T-19                               | The existing flow tests that take a review through two visits will fail once the gate is in the loops; the plan leaves finding them to the tests phase.                                                                                          | Run the harness suite after the generator changes and correct each such test to answer the first visit's findings.                                                       |

## Verdict

pass: every criterion is planned and the tasks fit the architecture; F-1 is behaviour the architecture adds and the tests and the audit must carry, and nothing critical is open.
