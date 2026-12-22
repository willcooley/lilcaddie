# Clubhouse tickets — plan audit

## Spec coverage

| Criterion | Tasks                                          | Covered? |
| --------- | ---------------------------------------------- | -------- |
| AC-1      | T-1, T-9, T-35, T-103, T-104                   | yes      |
| AC-2      | T-1, T-7                                       | yes      |
| AC-3      | T-9                                            | yes      |
| AC-4      | T-9                                            | yes      |
| AC-5      | T-9, T-35                                      | yes      |
| AC-6      | T-33, T-36                                     | yes      |
| AC-7      | T-34, T-36                                     | yes      |
| AC-8      | T-37                                           | yes      |
| AC-9      | T-10                                           | yes      |
| AC-10     | T-11                                           | yes      |
| AC-11     | T-49                                           | yes      |
| AC-12     | T-47                                           | yes      |
| AC-13     | T-2, T-12, T-38, T-47                          | yes      |
| AC-14     | T-12, T-38                                     | yes      |
| AC-15     | T-2, T-13, T-38                                | yes      |
| AC-16     | T-12, T-38, T-56                               | yes      |
| AC-17     | T-8, T-14, T-39, T-56                          | yes      |
| AC-18     | T-8, T-14, T-39                                | yes      |
| AC-19     | T-16, T-40                                     | yes      |
| AC-20     | T-16, T-40                                     | yes      |
| AC-21     | T-16, T-40                                     | yes      |
| AC-22     | T-41                                           | yes      |
| AC-23     | T-36                                           | yes      |
| AC-24     | T-17, T-40, T-79                               | yes      |
| AC-25     | T-49, T-103                                    | yes      |
| AC-26     | T-18                                           | yes      |
| AC-27     | T-19, T-42                                     | yes      |
| AC-28     | T-19, T-42                                     | yes      |
| AC-29     | T-20, T-42                                     | yes      |
| AC-30     | T-15, T-76                                     | yes      |
| AC-31     | T-21, T-43                                     | yes      |
| AC-32     | T-21                                           | yes      |
| AC-33     | T-1                                            | yes      |
| AC-34     | T-48, T-103                                    | yes      |
| AC-35     | T-3, T-22, T-45                                | yes      |
| AC-36     | T-3, T-27, T-39, T-56, T-77                    | yes      |
| AC-37     | T-23, T-45                                     | yes      |
| AC-38     | T-24, T-45                                     | yes      |
| AC-39     | T-25, T-45                                     | yes      |
| AC-40     | T-26, T-46                                     | yes      |
| AC-41     | T-28, T-44                                     | yes      |
| AC-42     | T-29, T-52, T-53, T-103                        | yes      |
| AC-43     | T-29, T-52, T-54                               | yes      |
| AC-44     | T-53                                           | yes      |
| AC-45     | T-27                                           | yes      |
| AC-46     | T-4, T-30, T-55                                | yes      |
| AC-47     | T-92, T-93, T-99, T-100, T-101, T-102          | yes      |
| AC-48     | T-96, T-97                                     | yes      |
| AC-49     | T-90, T-93, T-98, T-99, T-100                  | yes      |
| AC-50     | T-91, T-94, T-95                               | yes      |
| AC-51     | T-5, T-6, T-31                                 | yes      |
| AC-52     | T-5, T-6, T-32                                 | yes      |
| AC-53     | T-64, T-66, T-67                               | yes      |
| AC-54     | T-50, T-51, T-57, T-65, T-68, T-69, T-86, T-89 | yes      |
| AC-55     | T-57, T-70                                     | yes      |
| AC-56     | T-58, T-72                                     | yes      |
| AC-57     | T-73                                           | yes      |
| AC-58     | T-59, T-68, T-78, T-80, T-89                   | yes      |
| AC-59     | T-75, T-83                                     | yes      |
| AC-60     | T-60, T-84, T-85                               | yes      |
| AC-61     | T-61, T-81, T-82                               | yes      |
| AC-62     | T-75                                           | yes      |
| AC-63     | T-65, T-71, T-87                               | yes      |
| AC-64     | T-62, T-88                                     | yes      |
| AC-65     | T-63, T-74, T-79                               | yes      |

Every criterion has at least one task. The risks of impact.md were read against the tasks: each is met by a criterion with a task, but for the two the plan itself names under "Review of inputs" (the record of use filling for the server as a whole, left to the follow-up on limits; the accounts branch changing underneath, met by where the branch is cut).

No task serves no criterion: T-2 and T-4 are indexes for the reads of AC-13, AC-15 and AC-46; T-89 is the styles the two pages of AC-54 and AC-58 need; T-97, T-101 to T-104 are documents of what the criteria they name change.

## Architecture conformance

All tasks conform, with the two remarks F-1 and F-2 below. Every file a task creates has a line under "File placement" at the same path, and each file those lines copy exists at commit `bb6365a`: `V5__accounts.sql`, `access/EmailAddress.kt`, `project/ProjectStore.kt`, `access/PasswordRules.kt`, `project/ProjectRoutes.kt`, `record/RunView.kt`, `role_words.ts`, `projects_page.ts`, `project_page.ts`, `switch_off_dialog.ts`, `engine/attach.ts`. The files tasks change exist too, `packages/core/src/engine/status.ts` and `apps/clubhouse-web/src/styles.scss` among them.

No task writes what the investigation lists as there already: the tasks call `projectsSeenBy`, `bodyOf`, `isName`, `isUnseen`, `pageOf`, `emailAddressIn`, `UseRecord.add`, `RunRows`, `ShowMore` and `WrittenText` and write none of them again.

The edges of the design: each step of "Data flow" where data arrives names where it is checked and who is judged. Bodies: `bodyOf` at 64 KiB or 8 KiB (steps 1, 2); texts: `titleIn`, `descriptionIn` (step 2); the key in an address: `numberIn` (step 7); the key in a record: `ticketNamedBy` (step 13); the key at the start of a run: `ticketKeyIn` (step 15). The caller: `AccessRules` by role, `TicketStore` by `projectsSeenBy` in the statement that reads or writes. Sizes: 101 rows a page (step 6), 200 runs a ticket (step 7), 200 repositories and 50 runs each (step 11), 20,000 events already in memory (step 13), 5,000 tickets a project (step 3).

## Findings

| ID  | Severity | Where                                                       | Problem                                                                                                                                                                                                                                                                               | Recommendation                                                                                                                                  |
| --- | -------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md T-1, T-9; architecture.md "The tables", step 4, D-3 | The architecture names a third table, `ticket_counter`, which gives the numbers; the plan says only that the storage counts them and names no such table. The two do not contradict: T-1 owns the migration and T-9 the statement, and both say what must hold (from 1, never twice). | Build T-1 and T-9 as the architecture says: the counter is a table of V6, and `make` takes the number from it. No change to the plan is needed. |
| F-2 | Minor    | plan.md T-84; architecture.md "File placement"              | The task says the dialog asks "as `remove_dialog.ts` asks"; the placement says it copies `switch_off_dialog.ts`. Both are dialogs of the page that ask before something is taken away.                                                                                                | Copy `switch_off_dialog.ts`, as the placement says; it is the later of the two.                                                                 |
| F-3 | Minor    | plan.md U-4; spec.md AC-42                                  | `RecordStore` gains a dependency, and a test, `record/RepeatCheckInHeap.kt`, builds one by hand. No task names it, rightly, since tests are not tasks.                                                                                                                                | Change that test in the tests phase.                                                                                                            |

## Verdict

pass: every criterion has a task, the plan and the architecture describe one design, and the three findings are Minor.
