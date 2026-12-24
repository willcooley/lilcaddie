# Architecture map — audit

Made on 2026-12-24 by the session that built the last rounds, with no other reader, as the owner had asked for no helpers.

## Traceability

The tasks are those of `plan.md` that name the criterion, all ticked. The tests are those `tests.md` lists for it, the first four files where there are more. Each was verified by its row in the table "Functional checks" of `verification.md`. The last column but one says how: S with the running program, C on the page with a changed answer, T in tests alone.

| Criterion | Tasks                                          | Tests                                                                                                             | Verified by                | Seen    | Met? |
| --------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------- | ------- | ---- |
| AC-1      | T-1, T-3, T-44, T-50                           | parts.test.ts; graph.test.ts; manifests.test.ts; commands.test.ts; 2 more                                         | verification.md, row AC-1  | S       | yes  |
| AC-2      | T-1, T-3                                       | parts.test.ts; graph.test.ts; architecture.test.ts                                                                | verification.md, row AC-2  | S       | yes  |
| AC-3      | T-4, T-41, T-42, T-45                          | graph.test.ts; architecture_layout.test.ts; view.test.ts; describe.test.ts; 3 more                                | verification.md, row AC-3  | S       | yes  |
| AC-4      | T-4, T-45                                      | graph.test.ts; architecture_page.test.tsx; client.test.ts; open_kit.test.ts; 2 more                               | verification.md, row AC-4  | S       | yes  |
| AC-5      | T-3, T-5, T-49                                 | graph.test.ts; architecture_use.test.tsx; client.test.ts; architecture_page.test.tsx                              | verification.md, row AC-5  | S       | yes  |
| AC-6      | T-3, T-5, T-49                                 | graph.test.ts; architecture_use.test.tsx; client.test.ts                                                          | verification.md, row AC-6  | S       | yes  |
| AC-7      | T-5, T-23, T-49                                | graph.test.ts; architecture_page.test.tsx; map_proposals.test.ts; architecture_use.test.tsx; 1 more               | verification.md, row AC-7  | C       | yes  |
| AC-8      | T-5, T-45                                      | graph.test.ts; architecture_page.test.tsx                                                                         | verification.md, row AC-8  | S       | yes  |
| AC-9      | T-5, T-49                                      | graph.test.ts; architecture_page.test.tsx                                                                         | verification.md, row AC-9  | S       | yes  |
| AC-10     | T-49                                           | architecture_page.test.tsx; client.test.ts                                                                        | verification.md, row AC-10 | S       | yes  |
| AC-11     | T-1, T-43                                      | parts.test.ts; route.test.ts; client.test.ts; architecture_use.test.tsx                                           | verification.md, row AC-11 | S       | yes  |
| AC-12     | T-5, T-42                                      | graph.test.ts; architecture_layout.test.ts                                                                        | verification.md, row AC-12 | S       | yes  |
| AC-13     | T-5, T-49                                      | graph.test.ts; architecture_page.test.tsx                                                                         | verification.md, row AC-13 | S       | yes  |
| AC-14     | T-5, T-49                                      | graph.test.ts; architecture_page.test.tsx                                                                         | verification.md, row AC-14 | S       | yes  |
| AC-15     | T-45, T-534, T-535, T-536, T-537               | architecture_page.test.tsx; architecture_diagram.test.tsx; architecture_layout.test.ts; architecture_use.test.tsx | verification.md, row AC-15 | S       | yes  |
| AC-16     | T-49                                           | architecture_layout.test.ts; app_css.test.ts; architecture_use.test.tsx; architecture_diagram.test.tsx; 4 more    | verification.md, row AC-16 | S       | yes  |
| AC-17     | T-4, T-46                                      | graph.test.ts; view.test.ts; architecture.test.ts                                                                 | verification.md, row AC-17 | S       | yes  |
| AC-18     | T-19, T-21, T-23, T-46                         | architecture_page.test.tsx; map_proposals.test.ts; text.test.ts; cli_map.test.ts; 2 more                          | verification.md, row AC-18 | C       | yes  |
| AC-19     | T-23, T-46                                     | describe.test.ts; architecture_page.test.tsx                                                                      | verification.md, row AC-19 | S       | yes  |
| AC-20     | T-23, T-33, T-46, T-52, T-55                   | describe.test.ts; architecture_page.test.tsx; view.test.ts; cli_map.test.ts                                       | verification.md, row AC-20 | S       | yes  |
| AC-21     | T-23, T-46                                     | describe.test.ts; architecture_page.test.tsx; view.test.ts; architecture.test.ts; 13 more                         | verification.md, row AC-21 | S and C | yes  |
| AC-22     | T-21, T-46                                     | architecture_page.test.tsx; map_proposals.test.ts; architecture.test.ts; rule_check.test.ts                       | verification.md, row AC-22 | C       | yes  |
| AC-23     | T-8, T-30, T-46, T-53, T-54                    | topics.test.ts; architecture.test.ts; advice.test.ts; absences.test.ts; 4 more                                    | verification.md, row AC-23 | S       | yes  |
| AC-24     | T-8, T-46                                      | topics.test.ts; architecture_page.test.tsx; architecture.test.ts                                                  | verification.md, row AC-24 | S       | yes  |
| AC-25     | T-21, T-46                                     | architecture_page.test.tsx; map_proposals.test.ts                                                                 | verification.md, row AC-25 | C       | yes  |
| AC-26     | T-23, T-45                                     | architecture_page.test.tsx; architecture_diagram.test.tsx                                                         | verification.md, row AC-26 | C       | yes  |
| AC-27     | T-6                                            | advice.test.ts; doubt.test.ts                                                                                     | verification.md, row AC-27 | S       | yes  |
| AC-28     | T-6                                            | advice.test.ts; doubt.test.ts                                                                                     | verification.md, row AC-28 | S       | yes  |
| AC-29     | T-6                                            | advice.test.ts; architecture.test.ts                                                                              | verification.md, row AC-29 | S       | yes  |
| AC-30     | T-7                                            | advice.test.ts; graph.test.ts; view.test.ts; describe.test.ts; 1 more                                             | verification.md, row AC-30 | S       | yes  |
| AC-31     | T-6, T-47                                      | advice.test.ts; architecture_page.test.tsx                                                                        | verification.md, row AC-31 | S       | yes  |
| AC-32     | T-6                                            | advice.test.ts; architecture_page.test.tsx; architecture_diagram.test.tsx                                         | verification.md, row AC-32 | S       | yes  |
| AC-33     | T-6, T-47                                      | advice.test.ts; architecture_page.test.tsx; topics.test.ts; absences.test.ts; 9 more                              | verification.md, row AC-33 | S       | yes  |
| AC-34     | T-9, T-10, T-12, T-48                          | rules.test.ts; describe.test.ts; architecture.test.ts; rule_check.test.ts; 8 more                                 | verification.md, row AC-34 | S       | yes  |
| AC-35     | T-10, T-12, T-48                               | rules.test.ts; architecture_page.test.tsx; describe.test.ts; architecture.test.ts                                 | verification.md, row AC-35 | S       | yes  |
| AC-36     | T-11, T-17, T-26, T-48                         | rules.test.ts; architecture_page.test.tsx; view.test.ts; gates.test.ts; 5 more                                    | verification.md, row AC-36 | S and C | yes  |
| AC-37     | T-13, T-23, T-45                               | rule_output.test.ts; architecture_page.test.tsx; view.test.ts; rule_check.test.ts; 3 more                         | verification.md, row AC-37 | C       | yes  |
| AC-38     | T-23, T-45                                     | architecture_page.test.tsx; view.test.ts; rule_check.test.ts; architecture_layout.test.ts; 3 more                 | verification.md, row AC-38 | C       | yes  |
| AC-39     | T-13, T-48                                     | rule_output.test.ts; architecture_page.test.tsx; describe_rule_check.test.ts; view.test.ts; 1 more                | verification.md, row AC-39 | C       | yes  |
| AC-40     | T-11, T-17, T-48                               | rules.test.ts; view.test.ts; architecture.test.ts; rule_check.test.ts                                             | verification.md, row AC-40 | S       | yes  |
| AC-41     | T-17, T-26, T-48                               | architecture_page.test.tsx; view.test.ts; rule_check.test.ts; architecture.test.ts; 1 more                        | verification.md, row AC-41 | C       | yes  |
| AC-42     | T-21, T-23, T-48                               | architecture_page.test.tsx; describe.test.ts; view.test.ts; map_proposals.test.ts                                 | verification.md, row AC-42 | C       | yes  |
| AC-43     | T-23, T-48                                     | architecture_page.test.tsx; view.test.ts; map_proposals.test.ts                                                   | verification.md, row AC-43 | C       | yes  |
| AC-44     | T-9, T-48                                      | rules.test.ts; architecture_page.test.tsx                                                                         | verification.md, row AC-44 | S       | yes  |
| AC-45     | T-9, T-48                                      | rules.test.ts; architecture_page.test.tsx; describe.test.ts                                                       | verification.md, row AC-45 | S       | yes  |
| AC-46     | T-14, T-16, T-17, T-32, T-37, T-52             | describe_rule_check.test.ts; events.test.ts; rule_check.test.ts; server.test.ts; 12 more                          | verification.md, row AC-46 | T       | yes  |
| AC-47     | T-15, T-32, T-37                               | would_run.test.ts; rule_check.test.ts; cli_map.test.ts; trust.test.ts; 29 more                                    | verification.md, row AC-47 | S       | yes  |
| AC-48     | T-15                                           | rule_check.test.ts; trust.test.ts; cli_map.test.ts; server.test.ts; 5 more                                        | verification.md, row AC-48 | S and T | yes  |
| AC-49     | T-16, T-39                                     | architecture.test.ts; rule_check.test.ts                                                                          | verification.md, row AC-49 | S and T | yes  |
| AC-50     | T-24, T-27, T-28, T-29, T-31, T-35, T-38, T-51 | describe.test.ts; view.test.ts; cli_map.test.ts; server.test.ts; 1 more                                           | verification.md, row AC-50 | S       | yes  |
| AC-51     | T-25, T-31, T-35                               | architecture.test.ts; cli_map.test.ts; server.test.ts                                                             | verification.md, row AC-51 | S       | yes  |
| AC-52     | T-2, T-25, T-35                                | parts.test.ts; describe.test.ts; architecture.test.ts; cli_map.test.ts                                            | verification.md, row AC-52 | S       | yes  |
| AC-53     | T-1, T-35, T-40                                | parts.test.ts; server.test.ts; architecture.test.ts                                                               | verification.md, row AC-53 | S       | yes  |
| AC-54     | T-24, T-35                                     | describe.test.ts; describe_rule_check.test.ts; rules.test.ts; server.test.ts; 6 more                              | verification.md, row AC-54 | S       | yes  |
| AC-55     | T-18, T-20, T-33, T-36                         | map_proposals.test.ts; cli_map.test.ts; server.test.ts                                                            | verification.md, row AC-55 | S       | yes  |
| AC-56     | T-19, T-36                                     | map_proposals.test.ts                                                                                             | verification.md, row AC-56 | S and T | yes  |
| AC-57     | T-20, T-36                                     | map_proposals.test.ts; server.test.ts                                                                             | verification.md, row AC-57 | S       | yes  |
| AC-58     | T-40                                           | architecture.test.ts                                                                                              | verification.md, row AC-58 | S       | yes  |
| AC-59     | T-24, T-38                                     | architecture.test.ts; server.test.ts                                                                              | verification.md, row AC-59 | S       | yes  |
| AC-60     | T-3, T-25, T-39                                | wide_reads.test.ts; client.test.ts; architecture.test.ts; bundle.test.ts; 12 more                                 | verification.md, row AC-60 | S       | yes  |
| AC-61     | T-25, T-39, T-49                               | describe.test.ts; architecture_page.test.tsx; architecture.test.ts                                                | verification.md, row AC-61 | S       | yes  |
| AC-62     | T-23, T-40, T-49                               | graph.test.ts; architecture_page.test.tsx; architecture.test.ts                                                   | verification.md, row AC-62 | S       | yes  |
| AC-63     | T-22, T-23                                     | map_proposals.test.ts; server.test.ts                                                                             | verification.md, row AC-63 | S       | yes  |
| AC-64     | T-22, T-34, T-49                               | describe.test.ts; architecture_page.test.tsx; map_proposals.test.ts; cli_map.test.ts                              | verification.md, row AC-64 | S       | yes  |

## Deviations

What the documents say and the code does otherwise:

- `spec.md` AC-34 asks for every rule, and `architecture.md`, "Data flow" step 6, says that every one is listed. The code reads the first 5,000 (`MAX_RULES` in `rules.ts`) and names what is left out. The guide and `security.md` say so.
- `architecture.md` does not name `packages/viewer/src/installed.ts`, which came with T-261 to take one job out of `server.ts`.
- `impact.md` expected a new table. None was needed, as `plan.md` says under "Review of inputs".

The nine decisions of `architecture.md`, D-1 to D-9, were compared with the code: only `architecture_layout.ts` calls dagre 3.1.5; the page, the command line and the agent's tool all call `architectureOf`; `rules.checked` and the source `map` need no table; the check runs lint and typecheck; the tools are three; the dashboard refreshes no index; and approved text leaves `settleDecision` before memory is written.

What was not shown by a person's own hand: no person has approved a text for the map, or trusted a checkout and checked its rules, in the running program. AC-7, AC-18, AC-22, AC-25, AC-26, AC-37 to AC-39, AC-41 to AC-43 and AC-46 rest on changed answers and on tests that go through a real approval and a real check.

What stays open:

- V-1 and V-2 of `verification.md`: two text sizes below the rules of the visual review, on every page of the dashboard before this change. No criterion asks for a size. The visual review did not pass for them.
- A11Y-5 to A11Y-7 of `accessibility.md`, all Low, for a change of their own. A11Y-1 to A11Y-4 are fixed.
- Two tests that are not about the map failed once each in whole runs of this day, both for time: one in `refresh_limits.test.ts` (R-365) and one in `standards_samples.test.ts` (`verification.md`, "Integration tests"). The last whole run passed.
- SEC-1 to SEC-5 of `security.md` are false alarms, each marked with its reason.

The review findings, R-1 to R-366: 39 Critical, 198 Important, 129 Minor. 267 have a task in `plan.md`, all done. The other 99 are answered under "Review of inputs" there, most by a test. None that is Critical or Important is open. Those answered otherwise than recommended:

- R-260, Critical: a link in place of the settings is refused, as recommended. Settings that are not valid JSON still let an agent carry on, as an older test and `docs/ENGINEERING.md` have it on purpose.
- R-208: folders of built output are still not on the map, and the map says so.
- R-233 and R-253: only the plain form that runs one script is followed; with any other, every script counts.
- R-239: `Loading` went back to the dashboard and not into the kit.
- R-271: one setting, `zoomOnScroll`, is held by no test, as nothing a person sees changes without it.
- R-278: one of three places was open to it and is fixed.
- R-164 and R-365, both Minor, are left.

Reviews fifteen to twenty were made by the session that wrote the code. They are weaker for that than the fourteen before them, which others made.

## Verdict

pass: each of the 64 criteria has its tasks, its tests and a check in use, and no Critical or Important review finding is open.
