# Try a harness against lilcaddie for real — plan audit

Second audit. The first found three Important findings (F-1 to F-3) and
sent the plan back; the plan and the architecture were revised and read
again in full.

## Spec coverage

| Criterion | Tasks                     | Covered? |
| --------- | ------------------------- | -------- |
| AC-1      | T-9, T-13, T-14           | yes      |
| AC-2      | T-6, T-10                 | yes      |
| AC-3      | T-2                       | yes      |
| AC-4      | T-2                       | yes      |
| AC-5      | T-3                       | yes      |
| AC-6      | T-2                       | yes      |
| AC-7      | T-4                       | yes      |
| AC-8      | T-4                       | yes      |
| AC-9      | T-2                       | yes      |
| AC-10     | T-1, T-16, T-21           | yes      |
| AC-11     | T-16                      | yes      |
| AC-12     | T-16                      | yes      |
| AC-13     | T-5, T-16, T-25           | yes      |
| AC-14     | T-10                      | yes      |
| AC-15     | T-7, T-11                 | yes      |
| AC-16     | T-7, T-11                 | yes      |
| AC-17     | T-7, T-8, T-9, T-11, T-24 | yes      |
| AC-18     | T-15, T-19, T-20          | yes      |
| AC-19     | T-15                      | yes      |
| AC-20     | T-17, T-18, T-22, T-23    | yes      |
| AC-21     | T-10                      | yes      |
| AC-22     | T-15, T-21                | yes      |
| AC-23     | T-12, T-16                | yes      |

## Architecture conformance

All tasks conform. Each new source file has a line under "File placement"
naming a file that exists (`tokens.ts`, `install.ts`, `commands/demo.ts`).
T-6 builds the four lines D-2 names; T-7 and T-11 do what Data flow steps
2 and 6 say of the trust file.

## Findings

| ID  | Severity | Where                              | Problem                                                                                                                                                                                                                                              | Recommendation                                                                                                                                           |
| --- | -------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-4 | Minor    | `architecture.md` D-2, the table   | Each line is from the harness's documentation and none has been run. A harness run once may not load the repository's hooks or MCP entry, or may refuse a tool the script needs, and a check then reads "not seen" for a reason that is the trial's. | T-21 says so in the guide, and T-25 says no trial has been run. Only a person's own trial settles it.                                                    |
| F-5 | Minor    | the tests phase                    | The tests may not start `node` as a stand-in for a harness.                                                                                                                                                                                          | Build the stand-ins from the shell commands in `@lilcaddie/testing`.                                                                                     |
| F-6 | Minor    | `architecture.md` Data flow step 6 | If the process is killed between `recordTrust` and the `finally`, the entry and the folder both remain. Nothing in the plan cleans up after that.                                                                                                    | Accept: the entry names a temporary folder with fixed definitions, and a later `lilcaddie trust` elsewhere is not affected. Say so in the design (T-24). |
| F-7 | Minor    | `plan.md` T-6                      | Nothing in the plan holds the four lines to D-2's rule that none uses a skip-every-check flag.                                                                                                                                                       | Write a test in the tests phase that no trial line holds any of the flags D-2 names.                                                                     |

F-1, F-2 and F-3 of the first audit are closed: no task is a test and no
unit owns a test file; the trust entry is named as the one thing written
outside the trial repository and is taken out again (U-3, T-11); D-2 names
each harness's line and its source.

## Verdict

pass: no Critical or Important finding is open; four Minor ones are noted for the tests, the guide and the design.
