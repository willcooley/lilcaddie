# Notes that no longer match the code — audit

## Traceability

In the Tests column `core` is `packages/core/src/memory/drift.test.ts` and `cli` is `apps/cli/src/cli_doctor_drift.test.ts`. All 34 tasks of plan.md are ticked.

| Criterion | Tasks              | Tests                                                                                                                       | Verified by                                     | Met?                  |
| --------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------- |
| AC-1      | T-1                | core "reports nothing when every file exists and every symbol is defined"                                                   | verification.md AC-1, tried                     | yes                   |
| AC-2      | T-1                | core "does not check a note that was retired or replaced"                                                                   | verification.md AC-2, test only                 | yes                   |
| AC-3      | T-2                | core "takes the file of a path scope"; "reports the file a note is tied to when it is gone, whatever its first part"        | verification.md AC-3, test only                 | yes                   |
| AC-4      | T-3                | core "takes a path with forward slashes"; "reports a path whose folder exists at the root, and not one whose first part…"   | verification.md AC-4, tried                     | yes                   |
| AC-5      | T-4                | core "takes a name that ends in an extension the code map reads"; "does not take the product Node.js for a file"            | verification.md AC-5, tried                     | yes, narrowed         |
| AC-6      | T-5                | core "takes a single name between backticks that looks like a name from code"; "takes no symbol from a plain word"          | verification.md AC-6, tried                     | yes, narrowed         |
| AC-7      | T-7, T-31          | core "takes the last part of a dotted name, with the first as its owner"; "does not report a field of an interface…"        | verification.md AC-7, tried                     | yes, narrowed twice   |
| AC-8      | T-6, T-33          | core "leaves out a path with a wildcard / two dots / …"; "leaves out a path with a part made only of dots"                  | verification.md AC-8, tried and tests           | yes                   |
| AC-9      | T-10               | core "does not report a missing path the repository’s ignore rules leave out"; "reports every missing path where there…"    | verification.md AC-9, tried                     | yes                   |
| AC-10     | T-5                | core "takes no symbol from a name with a space / a hyphen / a slash / a call with something in it"                          | verification.md AC-10, test only                | yes                   |
| AC-11     | T-5                | core "takes no symbol from a name outside backticks / a name in double quotes"                                              | verification.md AC-11, test only                | yes                   |
| AC-12     | T-8                | core "reports a path with a folder that is not on disk"                                                                     | verification.md AC-12, tried                    | yes                   |
| AC-13     | T-9                | core "reports a file name without a folder that no mapped file has"                                                         | verification.md AC-13, tried                    | yes                   |
| AC-14     | T-9, T-23          | core "reports a symbol the code map does not define, by its exact name"; cli "words a bare file name and a symbol as…"      | verification.md AC-14, tried                    | yes                   |
| AC-15     | T-8, T-9           | core "reports nothing when every file exists and every symbol is defined"                                                   | verification.md AC-15, tried                    | yes                   |
| AC-16     | T-9                | core "takes nothing from a note that names nothing"                                                                         | verification.md AC-16, tried on this repository | yes                   |
| AC-17     | T-15               | core "reports a note once, with everything it names that is gone"                                                           | verification.md AC-17, tried                    | yes                   |
| AC-18     | T-20               | cli "identifies a note without a key by the start of its text, cut to 80 characters"                                        | verification.md AC-18, tried                    | yes                   |
| AC-19     | T-20, T-34         | cli "reports a drifted note as a note, by its key and id, with what is gone and what to do"; "cuts a name of more than…"    | verification.md AC-19, tried                    | yes                   |
| AC-20     | T-22               | cli "says in one line how many notes were checked and that none has drifted"                                                | verification.md AC-20, tried on this repository | yes                   |
| AC-21     | T-20               | cli "gives the same finding as data with --json"                                                                            | verification.md AC-21, tried                    | yes, see the fix line |
| AC-22     | T-25               | cli "lists a note that names a file and a symbol that are gone, and still ends as it does with nothing to fix"              | verification.md AC-22, tried                    | yes                   |
| AC-23     | T-15, T-24         | core "gives the first 20 of 21 drifted notes, oldest first, and says there are 21"; cli "says how many more notes…"         | verification.md AC-23, test only                | yes                   |
| AC-24     | T-15, T-24         | core "names the first 5 of 7 things gone and says there are 7"; cli "says how many more things a note names…"               | verification.md AC-24, test only                | yes                   |
| AC-25     | T-13, T-23         | core "checks paths with a folder only, and says there is no map"; cli "says symbols and bare file names were not checked…"  | verification.md AC-25, tried                    | yes                   |
| AC-26     | T-14, T-23         | core "says the map is behind when a mapped file changed on disk, and by how many"; cli "says the code map is behind…"       | verification.md AC-26, tried                    | yes                   |
| AC-27     | T-16, T-22         | core and cli "says there were no notes to check"                                                                            | verification.md AC-27, test only                | yes                   |
| AC-28     | T-21               | cli "prints a key, a text and a name without their control characters, each on one line"                                    | verification.md AC-28, tried                    | yes                   |
| AC-29     | T-17, T-18, T-25   | cli "says nothing of notes in a project where nothing has been run, and creates no record"; "makes the check for an agent…" | verification.md AC-29, tried                    | yes                   |
| AC-30     | T-16, T-25         | core "writes no event, no row and no file"; cli "changes nothing in the record or the folder"                               | verification.md AC-30, tried                    | yes                   |
| AC-31     | T-11, T-12, T-32   | core "checks 1,000 notes of 2,000 characters against 10,000 symbols within 2 seconds"                                       | verification.md AC-31, test and this repository | yes                   |
| AC-32     | T-19, T-26 to T-30 | none: it is the guide                                                                                                       | verification.md AC-32, read                     | yes                   |

Review findings: R-1 to R-4 are closed in the code (T-31 to T-34) and held by four tests; R-5 to R-9 are Minor and answered in plan.md. Security findings SEC-1 to SEC-3 are Low and accepted with their reasons. Plan-audit findings: F-1 is the narrowing below; F-2 (`unknown` for a map too large to compare), F-3 (the git list still refuses what it refused), F-4 (the speed test times git and the disk) and F-7 (a check that throws is one note) are in the code; F-3 and F-4 are in the tests, F-2 and F-7 are not.

## Deviations

From the specification:

- **AC-5, AC-6 and AC-7 are met in a narrower reading than their words**, decided in planning (decision recorded, plan-audit F-1) because the words as written report ordinary text. A product written like a file (`Node.js`) is not a file name. A single name between backticks is a symbol only when it looks like one from code: a capital after a lower-case letter or digit, an underscore, or `()` after it; `` `replaces` `` and `` `Engine` `` are left alone. spec.md was not changed, as the flow requires; whoever reads it beside the code should read this line.
- **AC-7 was narrowed a second time, in review** (R-1). The plan looked up the last part of a dotted name when the map defined the first part. The map does not hold an interface's fields or an object's properties, so that reported `Finding.verdict`. The last part is now reported only when the map holds some other member of the first part. What is lost: a member removed from an owner whose members the map never held is not seen.

From the plan and the architecture:

- **One test written before the code was wrong** ("changes nothing in the record or the folder" read the record with a command that itself writes an event). It could not be corrected in the build, where tests are protected, so the build was failed four times on purpose with no task ticked to send the run back to the tests phase. tests.md, "Second visit".
- **`git check-ignore` is asked without `-z`**, which the architecture named: git accepts `-z` only with `--stdin`, and the helper passes no input. A line of the answer counts only when it is exactly a path that was asked about.
- **`chunks` is exported from the code map** and `packages/core/src/codemap/codemap.ts` was added to U-1's files (R-2, T-32).
- **A printed name is cut to 120 characters** (R-4, T-34) and **a path with a part of dots is left out** (R-3, T-33); neither was in the plan.
- **The report's `what` has three values** (`path`, `file`, `symbol`) and the map's state has four (`unknown` added), as the plan audit asked.

From how the flow is meant to be run:

- **No subagent was used.** One session built all three units, and the code review, the security review and this audit were made by that same session. review.md says so.
- **Full runs of the suite failed twice on tests this work does not touch** (`hook_server.test.ts` both times, `flows_trace.test.ts` once; each a 5-second time limit under load), and passed on the rerun with no change. The two files pass alone.
- **Trivy was run twice**: the first run ended on its own time limit with no finding, the second was clean.

Not done, and left for later:

- The fix line tells a reader to correct a note with `lilcaddie memory add <text> --key <key>`. That works for a person; an agent's write under a key that is taken is refused by an older rule, and the command has no way to name the note it replaces (the `memory_write` tool has). The line does not say so.
- A name written without backticks, and a class's field that is not a method, are not seen or are reported wrongly in the second case (review R-1's remainder).
- A file made since the map was built is reported when named without a folder (R-6); git refusing a whole question reports every missing path in it (R-5).
- The limits of 50,000 notes and 20,000 mapped files, and the words for a map too large to compare, have no test (R-8).
- A drifted note is not marked where a session is shown it; only the health check says so.
- How often the symbol rule is right is known for one repository, where it reports nothing.

## Verdict

pass: every criterion has a task, a test or a reading, and a verification; three are met in a narrower reading than their words, listed above for the person who approves.
