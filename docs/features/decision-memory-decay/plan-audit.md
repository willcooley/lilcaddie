# A run's decisions stop crowding later runs � plan audit

This is the second audit. The first found two Important problems (F-1, F-2); the plan and the architecture were revised, and each is checked again below.

## Spec coverage

| Criterion | Tasks                                  | Covered? |
| --------- | -------------------------------------- | -------- |
| AC-1      | T-5, T-12                              | yes      |
| AC-2      | T-5, T-12                              | yes      |
| AC-3      | T-5, T-8, T-10, T-11, T-15, T-20, T-23 | yes      |
| AC-4      | T-1, T-3, T-4, T-9, T-24               | yes      |
| AC-5      | T-1, T-5                               | yes      |
| AC-6      | T-1, T-5, T-20, T-21, T-22             | yes      |
| AC-7      | T-2                                    | yes      |
| AC-8      | T-6                                    | yes      |
| AC-9      | T-6                                    | yes      |
| AC-10     | T-14                                   | yes      |
| AC-11     | T-12                                   | yes      |
| AC-12     | T-12                                   | yes      |
| AC-13     | T-11                                   | yes      |
| AC-14     | T-7                                    | yes      |
| AC-15     | T-13, T-16, T-17, T-18, T-19           | yes      |
| AC-16     | T-7                                    | yes      |

## Architecture conformance

All tasks conform. The number of decisions left out now has one path, the same in both documents: `shownMemories` returns it (T-11), `describeStatus` takes it (T-13), and the four files that print a status pass it on, each named in a task and owned by U-4 (T-16 to T-19), with the JSON field in T-17. The one query is described the same way in T-7 and in step 3 of "Data flow". The new file `packages/core/src/memory/decay.ts` has a line under "File placement" naming `packages/core/src/memory/memory.ts`, which exists. No task writes again what the investigation lists as existing: `relevantMemories`, `rankByTrackRecord`, `recall` and `maxClaimed`'s path are reused by name. The setting is checked in one place (`configSchema`), and the one read of uncontrolled size is limited to 200 rows.

## Findings

| ID  | Severity | Where                                                                                   | Problem                                                                                                                                                                     | Recommendation                                                                                |
| --- | -------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| F-1 | closed   | `plan.md` T-11, T-13, T-16 to T-19; `architecture.md` Components, Data flow step 5, D-6 | Was Important: the count had no path to the status. Now carried by `shownMemories` and passed by each caller, all owned by a unit.                                          | None.                                                                                         |
| F-2 | closed   | `plan.md` T-7; `architecture.md` Data flow step 3                                       | Was Important: the query was described two ways. Both now say the newest 200 runs of every loop, counted per loop.                                                          | None.                                                                                         |
| F-3 | closed   | `plan.md`                                                                               | Was Minor: four tasks were tests. They are gone; AC-11 and AC-12 are on T-12.                                                                                               | None.                                                                                         |
| F-4 | Minor    | `impact.md` Risks, "A memory left out is still recorded as shown"                       | The test it names is in no task, as tests have their own phase.                                                                                                             | Write in the tests phase a test that the exposure of a status does not name a faded decision. |
| F-5 | Minor    | `architecture.md` Data flow step 3, `spec.md` AC-16                                     | With several loops, the 200 rows are shared, so a loop that runs rarely can have fewer of its later runs counted than there were, and a decision of it is shown for longer. | Say so in the guide (T-20) and the roadmap (T-24).                                            |

## Verdict

pass: no Critical or Important finding is open; two Minor ones are noted for the tests and the documents.
