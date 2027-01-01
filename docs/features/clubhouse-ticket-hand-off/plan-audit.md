# Handing a ticket to an agent — plan audit

## Spec coverage

| Criterion | Tasks                         | Covered? |
| --------- | ----------------------------- | -------- |
| AC-1      | T-1, T-3, T-4, T-6, T-7, T-26 | yes      |
| AC-2      | T-3, T-4                      | yes      |
| AC-3      | T-2                           | yes      |
| AC-4      | T-2                           | yes      |
| AC-5      | T-2                           | yes      |
| AC-6      | T-1, T-2, T-7                 | yes      |
| AC-7      | T-5, T-26                     | yes      |
| AC-8      | T-4                           | yes      |
| AC-9      | T-4                           | yes      |
| AC-10     | T-3                           | yes      |
| AC-11     | T-9, T-12, T-19, T-20, T-22   | yes      |
| AC-12     | T-11, T-20, T-22, T-27        | yes      |
| AC-13     | T-11                          | yes      |
| AC-14     | T-13                          | yes      |
| AC-15     | T-11, T-20                    | yes      |
| AC-16     | T-11, T-18, T-20, T-22, T-27  | yes      |
| AC-17     | T-11, T-20, T-22              | yes      |
| AC-18     | T-11                          | yes      |
| AC-19     | T-9                           | yes      |
| AC-20     | T-9                           | yes      |
| AC-21     | T-8, T-29                     | yes      |
| AC-22     | T-10                          | yes      |
| AC-23     | T-10                          | yes      |
| AC-24     | T-18                          | yes      |
| AC-25     | T-11                          | yes      |
| AC-26     | T-14, T-15, T-16              | yes      |
| AC-27     | T-16, T-17, T-28              | yes      |
| AC-28     | T-16, T-17                    | yes      |
| AC-29     | T-16                          | yes      |
| AC-30     | T-12, T-17, T-21, T-23, T-27  | yes      |
| AC-31     | T-17, T-21, T-23              | yes      |
| AC-32     | T-14                          | yes      |
| AC-33     | T-13                          | yes      |
| AC-34     | T-24, T-29                    | yes      |
| AC-35     | T-25                          | yes      |
| AC-36     | T-25                          | yes      |

## Architecture conformance

All tasks conform. Both new files have a line under "File placement" at the path the plan gives, each naming the file it copies. No task writes again what the investigation lists as there to call: the limit of senders, the reading of a body, the asking of a server, the quoting of a text and the taking out of secrets are used as they are.

## Findings

| ID  | Severity | Where                         | Problem                                                                                                                                            | Recommendation                                                                                       |
| --- | -------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md T-17, T-19            | A test holds the package's index to one name with "ticket" in it, so `describeWholeTicket` cannot be given from there.                             | Reach it through `Engine.ticketInFull`, as T-12 says, and leave the index's values as they are.      |
| F-2 | Minor    | architecture.md, Data flow 10 | `quoted` puts two characters before each line, so a description of very many short lines can pass the 24,000 characters a tool's answer is cut at. | Have `loop_status` answer the whole ticket under a limit of its own, which the server has a way for. |
| F-3 | Minor    | architecture.md, Decisions    | The decisions were recorded in the run after the architecture phase had ended, not in it.                                                          | None: all are recorded, before any code is written.                                                  |

Checked beside the tables: every risk of impact.md has a task or a criterion; every step of the data flow where something arrives from outside names where it is checked, who judges the caller and what bounds its size.

## Verdict

pass: every criterion has a task, and nothing found is Critical or Important.
