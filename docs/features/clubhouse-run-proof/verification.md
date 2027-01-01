# Fuller proof on the page of a run — verification

The built server ran on this machine with PostgreSQL in Docker, and installed Chrome opened its page. A script outside the repository sealed and sent made-up records as a linked checkout does, and one real one: the record of the run `r_my7w89b829f69c`, 2 MB, from a copy of its store.

## Functional checks

| Criterion | What I did                                                                                   | What happened                                                                                                                                                               | Result |
| --------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Opened a made-up run approved at `ship`, and the real run                                    | "Approval of the phase ship" in both; the real one shows the owner's own approval of that day                                                                               | pass   |
| AC-2      | Read all six acts of that run                                                                | Each has its date and time                                                                                                                                                  | pass   |
| AC-3      | The same                                                                                     | Each has the name the record gives: "Dana", "mcp:claude"                                                                                                                    | pass   |
| AC-4      | Read its three waivers                                                                       | "Waiver for the check grep:no-todo", and so for `grep:no-secret` and `grep:no-log`                                                                                          | pass   |
| AC-5      | The same; one confirmed and then revoked, one refused, one left                              | "revoked", "refused", "waiting for a person". A waiver confirmed and no more was seen in the tests only                                                                     | pass   |
| AC-6      | Read the revoked one                                                                         | "confirmed … by cli:dana" and "revoked … by cli:kim", each with its time                                                                                                    | pass   |
| AC-7      | Read its break-glass                                                                         | "protected files could be changed until 1 Mar 2026, 05:40"                                                                                                                  | pass   |
| AC-8      | Read the change let through                                                                  | "A change to protected files was let through", with the file                                                                                                                | pass   |
| AC-9      | Read the waivers, the break-glass and the change                                             | "in the phase build" with each                                                                                                                                              | pass   |
| AC-10     | Compared the list with the record                                                            | The same order                                                                                                                                                              | pass   |
| AC-11     | Read the reasons and a note of two lines                                                     | All shown, the note on two lines                                                                                                                                            | pass   |
| AC-12     | Sent the same run at the level `results`                                                     | "Notes, reasons and the files they are about are not shown, because this record was sent without them." No such text is in the answer                                       | pass   |
| AC-13     | Opened a run with no act                                                                     | "This record holds no approval of a phase, no waiver and no break-glass."                                                                                                   | pass   |
| AC-14     | Read the runs with acts and without                                                          | The sentence on waivers recorded for every run is on each                                                                                                                   | pass   |
| AC-15     | Overwrote a held record in the scratch database and opened its run                           | "is not known"; `acts` is null; the mark is "not verified"                                                                                                                  | pass   |
| AC-16     | Sent acts with a number for a phase, a list for a note, a word for a time and nothing at all | All four acts and both phases are shown, without those fields                                                                                                               | pass   |
| AC-17     | Sent 251 acts, and exactly 200                                                               | The latest 200 of 251, from the 52nd on; all of the 200                                                                                                                     | pass   |
| AC-18     | The same                                                                                     | "The record holds 251 of these. The latest 200 are shown."; nothing of the kind at 200                                                                                      | pass   |
| AC-19     | Sent notes of 2,000 and of 2,001 characters                                                  | The first is whole; the second ends at 2,000 with "Only the first 2,000 characters are shown."                                                                              | pass   |
| AC-20     | Sent break-glasses with 20, 21 and 45 paths                                                  | Nothing more, "and 1 more", "and 25 more"                                                                                                                                   | pass   |
| AC-21     | Read an advisory check that failed                                                           | "advice not met"                                                                                                                                                            | pass   |
| AC-22     | Read an advisory check that passed                                                           | "passed, advisory only"                                                                                                                                                     | pass   |
| AC-23     | Read the phase of both                                                                       | "passed"                                                                                                                                                                    | pass   |
| AC-24     | Opened a run whose required check failed beside advice that passed                           | "failed"                                                                                                                                                                    | pass   |
| AC-25     | Put a run on a ticket and opened the Board                                                   | Its bar says "plan: passed", where advice was not met, and "build: failed", as the run's page does. The bars on the other pages are the same component, and were not opened | pass   |
| AC-26     | Read the counts                                                                              | "1 of 1 required checks passed, 1 of 2 advisory"                                                                                                                            | pass   |
| AC-27     | Sent checks that do not say whether they are required                                        | Taken as required: "1 of 2 checks passed", and the phase failed                                                                                                             | pass   |
| AC-28     | Asked for the run as an administrator                                                        | Status 200 with its six acts. A member of the project was tried in the tests only                                                                                           | pass   |
| AC-29     | Asked as a person with an account and no project                                             | Status 404 with the same words as for a run that does not exist; the rows of the checkout's runs were unchanged                                                             | pass   |

From the plan audit:

- F-1, the size of a long answer: 251 acts with long texts give 440,614 bytes, in 70 ms (seven runs, 56 to 108) on this machine. A bar of phases asks for the same answer, so a card on the Board with such a run brings it too.
- F-2, names: `cli:dana` and `mcp:claude` are shown as the record has them, by D-6. They can be read, and are not a person's name.

Not tried: a real phone, a screen reader, a browser other than Chrome, and an older server or an older checkout (an answer without the new fields is held by the page's tests).

## Visual checks

13 pictures, each opened and looked at, held to the rules of `lilcaddie-visual-review`: passes, with one Minor finding that is older than this change.

- `screenshots/run-acts.png` — A run with six acts, 1280 wide.
- `screenshots/run-acts-dark.png` — The same, dark.
- `screenshots/run-acts-768.png` — The same, 768 wide.
- `screenshots/run-acts-320.png` — The same, 320 wide.
- `screenshots/run-acts-200pc.png` — The same at 200%, its top. What is below was measured and not photographed.
- `screenshots/run-acts-focus.png` — The same with the focus of the keyboard on the first link.
- `screenshots/run-acts-results.png` — The same run sent without what people wrote.
- `screenshots/run-none.png` — A run with no act, whose phase failed.
- `screenshots/run-none-320.png` — The same, 320 wide.
- `screenshots/run-not-known.png` — A run whose record can no longer be read.
- `screenshots/run-not-known-320.png` — The same, 320 wide.
- `screenshots/run-odd.png` — A record that lacks fields or holds them in another kind.
- `screenshots/run-many.png` — 251 acts with long texts, the top of the list.

The pictures at 200%, with the focus and 320 wide of the two empty states were taken from the same build minutes earlier, in the accessibility phase.

| ID  | Severity | Screenshot          | Where             | Rule, and what was measured                                                                                                                                                                            | Fix                                                    |
| --- | -------- | ------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| V-1 | Minor    | `run-not-known.png` | The part "Phases" | R28: Of a record that cannot be read it says "This record holds no phase", which is not known. It said so before this change; the part above and the mark beside it say that the record proves nothing | Say that the phases are not known where `acts` is null |

Not checked:

- R8 and R26: the page while it is asked for, which this change does not touch, was not photographed.
- R18 for touch (44 by 44): tried with a mouse and keyboard only.
- R31: reduced motion was not turned on. The change moves nothing.
- R10 and R11: by eye only. The text has the size of the text around it.

## Integration tests

`pnpm verify` (build, types, lint, tests, format), after the last change to the code: exit 0. Turborepo gave the results of what had not changed since the last run of it. TypeScript 11,139 passed, 0 failed, 27 skipped (they are for other systems); Kotlin, with PostgreSQL in Docker, 861 passed, 0 failed. lilcaddie runs the tests again when this phase ends.
