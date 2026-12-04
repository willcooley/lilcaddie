# Decisions fade from later runs — verification

What was run: the command line built from this tree
(`apps/cli/dist/lilcaddie.js`), in a new git repository under a temporary
folder holding a copy of this repository's `.lilcaddie/` definitions, with
the one-phase loop `example`.

What stopped it: a run in that repository cannot be ended by an agent.
`lilcaddie advance` answered that nobody has agreed to run what the folder
defines, and that a person runs `lilcaddie trust`; `abort` is a person's
too. So only the first run was seen there, and every later run of a
criterion was seen through the command line's own tests, which run the same
commands in the test process with the definitions trusted.

## Functional checks

| Criterion            | What I did                                                                                                                    | What happened                                                                                                                                                                                                                                                          | Result        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| AC-1                 | In the throwaway repository: `start example`, `decide "Which retry strategy?" …`, `status`                                    | The status shows `(decision, loop:example) Which retry strategy? → exponential backoff (Matches the client default.)` and no line about decisions left out                                                                                                             | pass          |
| AC-15 (nothing left) | `status --json` in the same run                                                                                               | `decisionsNotShown` is 0 and `memories` holds the one decision                                                                                                                                                                                                         | pass          |
| AC-11                | `memory recall "retry strategy"` there                                                                                        | The decision is returned                                                                                                                                                                                                                                               | pass          |
| AC-12                | `memory list` there                                                                                                           | The decision is listed                                                                                                                                                                                                                                                 | pass          |
| AC-2, AC-3, AC-15    | Not seen with the built command line: later runs could not be started there. Ran `cli_decay.test.ts` (6 tests)                | All 6 pass: shown in the third later run; in the fourth the status says `1 decision from earlier runs is no longer shown here. \`lilcaddie memory recall <query>\` still finds it.`, the document says `decisionsNotShown: 1`, and recall and the list still return it | pass, by test |
| AC-4, AC-5, AC-6     | Not seen with the built command line: the settings file is under the same trust. Ran `project.test.ts` and `describe.test.ts` | Pass: 3 with no setting; 0 shows a decision to its own run only; `"always"` shows it to the fourth later run                                                                                                                                                           | pass, by test |
| AC-7                 | The same                                                                                                                      | 51, -1, 1.5, `"never"` and `null` are each rejected, the message naming `a whole number from 0 to 50, or "always"`                                                                                                                                                     | pass, by test |
| AC-8, AC-9, AC-13    | `decay.test.ts`, `describe.test.ts`                                                                                           | Pass                                                                                                                                                                                                                                                                   | pass, by test |
| AC-10                | `briefing.test.ts`                                                                                                            | Pass                                                                                                                                                                                                                                                                   | pass, by test |
| AC-14, AC-16         | `describe.test.ts`: 196 and 197 runs of another loop after four later ones                                                    | Set aside at 196, kept at 197                                                                                                                                                                                                                                          | pass, by test |

Not verified: the feature in a live session of any harness, and the faded
state through the built command line. A person can see the second with, in
a repository whose definitions they have trusted: a loop of one phase, a
`lilcaddie decide` in its first run, four more runs of it, then
`lilcaddie status`.

R-4 of the code review: the roadmap's row now says what was tried and what
was not.

## Visual checks

No user interface.

## Integration tests

`pnpm run test` exits 0: 2,494 tests pass (shared 85, core 1,028, harness
650, command line 480, MCP server 76, viewer 175).
