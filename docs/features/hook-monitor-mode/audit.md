# Monitor mode for hooks — audit

## Traceability

Tests are named by file: `project` is `packages/core/src/project/project.test.ts`,
`would_refuse` is `packages/core/src/guard/would_refuse.test.ts`, `hooks_monitor`
is `packages/harness/src/hooks_monitor.test.ts`, and `cli_guard`, `cli_brief`
and `cli_doctor` are in `apps/cli/src/`. "Verified by" names the row of the
table in `verification.md`.

| Criterion | Tasks                     | Tests                                                                                                                                                   | Verified by                       | Met? |
| --------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---- |
| AC-1      | T-2, T-18                 | hooks_monitor: "lets a write to a protected file through …", and the reserved-file and second-writer tests                                              | verification.md, row AC-1         | yes  |
| AC-2      | T-19                      | hooks_monitor: "lets a write to a protected file through, telling the agent …"                                                                          | verification.md, row AC-2         | yes  |
| AC-3      | T-6, T-7, T-8, T-13, T-18 | would_refuse: "is kept with its reason, tool, session, harness, run, phase and time"; hooks_monitor: "keeps the would-be refusal …"                     | verification.md, row AC-3         | yes  |
| AC-4      | T-5, T-8                  | would_refuse: "is one ledger event of its own kind …"                                                                                                   | verification.md, row AC-4         | yes  |
| AC-5      | T-1, T-17                 | project: "is "enforce" where the settings name none"; hooks_monitor: "refuses a write to a protected file where no guard mode is named …"               | verification.md, row AC-5         | yes  |
| AC-6      | T-1, T-17                 | project: "is "%s" where the settings say so"; hooks_monitor: "refuses the same write where the guard mode is named "enforce""                           | verification.md, row AC-6         | yes  |
| AC-7      | T-3, T-4                  | project: "is rejected where it is neither, naming the two values it accepts"                                                                            | verification.md, row AC-7         | yes  |
| AC-8      | T-11, T-24, T-26          | would_refuse: "is newest first", and the 500 and 501 row tests; cli_guard: "lists the would-be refusals newest first …"                                 | verification.md, row AC-8         | yes  |
| AC-9      | T-11, T-24                | would_refuse: "holds only those kept in the hours asked for", "accepts 1 hour and 672 hours"; cli_guard: "lists only those kept in the hours asked for" | verification.md, row AC-9         | yes  |
| AC-10     | T-11, T-24, T-40, T-44    | would_refuse: "refuses %s hours …"; cli_guard: "refuses --hours %s …"                                                                                   | verification.md, row AC-10        | yes  |
| AC-11     | T-11, T-24                | would_refuse: "is empty where none is kept"; cli_guard: "says the guard refuses, and that none was kept …"                                              | verification.md, row AC-11        | yes  |
| AC-12     | T-23, T-25                | cli_guard: "prints one versioned document for a script …"                                                                                               | verification.md, row AC-12        | yes  |
| AC-13     | T-28                      | cli_doctor: "says the guard refuses nothing in monitor mode …", "says nothing of the guard in enforce mode …"                                           | verification.md, row AC-13        | yes  |
| AC-14     | T-12, T-13, T-27          | would_refuse: "counts those kept after an instant …"; cli_brief: the three "brief in monitor mode" tests                                                | verification.md, row AC-14        | yes  |
| AC-15     | T-22                      | hooks_monitor: "still fails a phase whose gate fails"                                                                                                   | verification.md, row AC-15        | yes  |
| AC-16     | T-18, T-21                | hooks_monitor: "refuses again from the next write once the mode is changed back to "enforce""                                                           | verification.md, row AC-16        | yes  |
| AC-17     | T-20                      | hooks_monitor: "is refused in %s mode, with nothing changed and nothing kept", "is let through for a tool that only reads it"                           | verification.md, row AC-17        | yes  |
| AC-18     | T-9                       | would_refuse: "keeps a reason of exactly 2,000 characters whole"                                                                                        | verification.md, row AC-18, AC-19 | yes  |
| AC-19     | T-9                       | would_refuse: "keeps the first 2,000 characters of a longer reason and marks it as cut"; cli_guard: "marks a reason that was cut"                       | verification.md, row AC-18, AC-19 | yes  |
| AC-20     | T-10, T-46                | would_refuse: "keeps a reason without the secret that was in it"                                                                                        | verification.md, row AC-20        | yes  |

Correct: each row of the verification does what its criterion says, with two
limits it states itself. AC-2 was observed as the hook's reply, not as an
agent reading it in a harness. AC-9 and AC-14 were observed with every
would-be refusal inside the period; the cut-off and "since the last brief"
are held by the tests.

Coherent: the code matches the four decisions. D-1, one setting with two
values (`GUARD_MODES`). D-2, a table and an event kind of their own, written
together. D-3, `settingsWrite` refuses in both modes before the mode is read.
D-4, nothing is written on an enforced refusal.

## Deviations

From the plan and the architecture:

- **Files changed that neither document foresaw.** The review's findings
  moved code into `packages/core/src/engine/report.ts` (`checkedHours`),
  `packages/core/src/store/ledger.ts` (`liveRun`), `packages/shared/src/env.ts`
  (`HOUR_MS`), and changed `packages/core/src/activity/activity.ts` and
  `usage.ts` to use them. The plan's U-2 was extended to own them;
  `architecture.md` and `impact.md` were not, and no longer list every file.
  `architecture.md` also says `listWouldRefusals` is the one place that
  checks `--hours`; the check is now `checkedHours`, which it calls.
- **Ten files outside the feature were changed for the scanners** (the
  plan's U-6): a scanner directive with a one-line reason at each false
  positive. The owner agreed to this when the security phase stopped.
- **`packages/core/src/store/store.test.ts` was not extended** for the new
  table, which `docs/ENGINEERING.md` §5 step 5 asks for. Test files were
  protected by the time this was noticed, and the plan had no task for it.
  The table's existence and behaviour are proved by `would_refuse.test.ts`.
  This is open: a small follow-up.
- **`tool` may be null** in a would-be refusal, where the plan's T-6 implied
  a value: a payload need not name its tool, and the rules forbid an empty
  string for "absent".
- **T-3 needed no code**: the message for a rejected mode already names both
  values, from the schema.
- **Two tests were wrong as first written** and were corrected on a return to
  the tests phase: one closed its store before an asynchronous call finished,
  and one expected "No would-be refusal is kept.", which would be untrue when
  older ones exist; it now says "was kept in the last 24 hours". Six tests
  were added on a second return, for the review, and one line of one test was
  rewritten on a third, for a scanner.
- **`plan.md` "Review of inputs" names three wrong task numbers** (plan audit
  F-1); the task lines are right. Left as written.
- **The work was committed while the run was in progress**, by another
  session in this checkout, with the tune work (commit `b6b25fd` on
  `develop`), before the security review had passed. What changed after that
  commit (the scanner directives, two test lines, these documents) is not
  committed.
- **The lilcaddie MCP server went stale** when the code was rebuilt; from the
  build phase on, the run was driven from the command line.

Plan audit findings: F-1 left (above); F-2 done under T-8 and tested (R-5);
F-3 done in the review (no shipped skill edits `config.json`); F-4 done in
T-24 and tested (R-6).

Review findings: R-1 to R-6 (Important) fixed by T-40 to T-44 and six tests;
R-7 fixed by T-45; R-8 fixed (the summary was set again); R-9 to R-14 (Minor)
left as the review recommends, R-10 added to the guide's limits.

Security findings: SEC-2 (Critical, `cross-spawn`) fixed in the lock file
outside this run; SEC-4 fixed in the test; SEC-5 to SEC-8 false positives,
suppressed with reasons; SEC-1 and SEC-3 (Low) accepted and documented.

Not verified anywhere: an agent in a live harness being shown the advice;
Codex, Gemini CLI and OpenCode at all; the migration on a store made by an
older lilcaddie, beyond the store opening in every test.

## Verdict

pass: every criterion has a task, a test and an observed check, and every Critical and Important finding of the reviews is resolved; the deviations are listed, and one small follow-up (the store test) is open.
