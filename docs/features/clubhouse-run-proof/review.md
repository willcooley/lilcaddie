# Fuller proof on the page of a run — code review

## Scope

The uncommitted change on `feature/clubhouse-run-proof` over f6e12f2: ten files of code and documents, eight of tests. Read line by line against spec.md, plan.md and architecture.md, and looked at in a browser against a real server. Reviewed by the agent that wrote it, so nobody else has read it.

## Findings

| ID  | Severity  | Where                                                | Problem                                                                                                                                                                                                                                                                      | Recommendation                                              |
| --- | --------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| R-1 | Important | `apps/clubhouse-web/src/app/run_acts.tsx`, `RunActs` | "This record holds no approval" can be false. A person's approval of a decision (`decision.approved`) is in the record too, and this part does not show those.                                                                                                               | Say "no approval of a phase, no waiver and no break-glass". |
| R-2 | Important | `apps/clubhouse-web/src/app/run_acts.tsx`, `RunActs` | At the level `results` the page says that notes and reasons were not sent. The files and paths of a waiver, a break-glass or a change let through were not sent either (AC-12 counts them among the written words), so an act without a file looks like one that named none. | Name the files in that sentence.                            |
| R-3 | Important | `apps/clubhouse-web/src/app/run_acts.test.ts`        | Two behaviours have no test: that a finding's own text says when it was cut, and that an act which names no path shows no empty list.                                                                                                                                        | Add a test of each.                                         |

What the other passes found nothing in:

- Failure paths: nothing is opened or written. What cannot be read is `null`, never an empty list.
- Repetition: `textIn`, `parseWrittenTime`, `WrittenText`, `When`, `Identifier` and `standingOf` are called, not written again. No other code in the server cuts a text or reads a flag.
- Placement: both new files sit beside the file they copy.
- Cost: one pass over at most 20,000 events. A record with 250 long notes gives an answer of 440 KB in under 70 ms on this machine.
- Access: the acts are read after `checkedFor` has let the caller in.

## Second visit

R-1 to R-3 are closed, each read again in the code:

- R-1: the page says "no approval of a phase, no waiver and no break-glass". Its test failed before the change and passes now.
- R-2: the sentence names the files too. Its test failed before the change and passes now.
- R-3: both tests are there and pass. The behaviour was there already, so neither was seen to fail.

The change since the first visit is those two sentences and those tests. No new finding.

## Verdict

approve: no finding is open.
