# The run's record travels with its commits — plan audit

Second audit. The first found four Important findings (F-1 to F-4) and sent
the plan back; the plan and the architecture were revised and read again in
full.

## Spec coverage

| Criterion | Tasks                              | Covered? |
| --------- | ---------------------------------- | -------- |
| AC-1      | T-19, T-23, T-24, T-25, T-30, T-33 | yes      |
| AC-2      | T-23, T-24                         | yes      |
| AC-3      | T-23                               | yes      |
| AC-4      | T-19                               | yes      |
| AC-5      | T-21, T-25                         | yes      |
| AC-6      | T-25                               | yes      |
| AC-7      | T-22, T-24                         | yes      |
| AC-8      | T-2, T-11, T-17, T-20, T-26        | yes      |
| AC-9      | T-1, T-7, T-9, T-10                | yes      |
| AC-10     | T-1, T-9                           | yes      |
| AC-11     | T-8, T-26                          | yes      |
| AC-12     | T-5, T-12, T-26                    | yes      |
| AC-13     | T-2, T-11                          | yes      |
| AC-14     | T-26, T-36                         | yes      |
| AC-15     | T-4, T-16, T-17, T-27              | yes      |
| AC-16     | T-13, T-15                         | yes      |
| AC-17     | T-3, T-14                          | yes      |
| AC-18     | T-13                               | yes      |
| AC-19     | T-13                               | yes      |
| AC-20     | T-27                               | yes      |
| AC-21     | T-27                               | yes      |
| AC-22     | T-27                               | yes      |
| AC-23     | T-4, T-16                          | yes      |
| AC-24     | T-29                               | yes      |
| AC-25     | T-4                                | yes      |
| AC-26     | T-4                                | yes      |
| AC-27     | T-3, T-14                          | yes      |
| AC-28     | T-16, T-28                         | yes      |

## Architecture conformance

All tasks conform. Each new source file has a line under "File placement"
naming a file that exists. T-19 and T-20 do what Data flow step 1 now says
of the command's full path and of a hooks folder outside the git folder;
T-24 and T-28 do what steps 2 and 9 say of the activity record.

## Findings

| ID  | Severity | Where                                     | Problem                                                                                                                                                                                                              | Recommendation                                                                                                          |
| --- | -------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| F-5 | Minor    | `architecture.md` Data flow steps 6 and 7 | `run.attached` is appended after `run.completed`. Whether `verifyBundle` accepts a record with an event after the run completed, and whether a signed approval still verifies, is assumed and not established.       | The tests phase holds it with a test that attaches and then verifies; if it does not hold, the build stops and says so. |
| F-6 | Minor    | `architecture.md` Data flow step 1        | In a git worktree the hooks folder is shared, so `claim on` in one turns claiming on in all. Each commit still claims the run of the checkout it is made in.                                                         | T-33 says so in the guide.                                                                                              |
| F-7 | Minor    | `architecture.md` Data flow step 5        | The commits named are those of the branch checked out when a person attaches.                                                                                                                                        | T-33 says so in the guide.                                                                                              |
| F-9 | Minor    | `architecture.md` Data flow step 1        | The step is shell, run by the shell git brings with it. On Windows that is Git for Windows' own; a path with spaces or backslashes in it must survive that shell. Nothing but a real commit on Windows will show it. | The tests phase makes a real commit through the installed step, on the machine the tests run on.                        |

F-1 to F-4 and F-8 of the first audit are closed: no task is a test and no
unit owns a test file; the step carries lilcaddie's full command; a hooks
folder outside the git folder is refused; `bundle check` is unrecorded and
`verifyClaims` writes nothing; `claim add` is anyone's and unrecorded.

## Verdict

pass: no Critical or Important finding is open; four Minor ones are noted for the tests and the guide.
