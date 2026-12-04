# Monitor mode for hooks — tests

## Unit

Through the engine and the project loader, on a real store in a temporary
folder.

- AC-5, AC-6 `packages/core/src/project/project.test.ts` — "is "enforce" where the settings name none"; "is "%s" where the settings say so" (enforce, monitor)
- AC-7 `packages/core/src/project/project.test.ts` — "is rejected where it is neither, naming the two values it accepts"
- AC-3 `packages/core/src/guard/would_refuse.test.ts` — "is kept with its reason, tool, session, harness, run, phase and time"; "is kept without a run or a phase where no run is live"
- AC-4 `packages/core/src/guard/would_refuse.test.ts` — "is one ledger event of its own kind, told apart from every other record"
- AC-18 `packages/core/src/guard/would_refuse.test.ts` — "keeps a reason of exactly 2,000 characters whole"
- AC-19 `packages/core/src/guard/would_refuse.test.ts` — "keeps the first 2,000 characters of a longer reason and marks it as cut"
- AC-20 `packages/core/src/guard/would_refuse.test.ts` — "keeps a reason without the secret that was in it"
- AC-8 `packages/core/src/guard/would_refuse.test.ts` — "is newest first"
- AC-9 `packages/core/src/guard/would_refuse.test.ts` — "holds only those kept in the hours asked for"; "accepts 1 hour and 672 hours"
- AC-10 `packages/core/src/guard/would_refuse.test.ts` — "refuses %s hours, naming the range it accepts, and lists nothing" (0, 673, 1.5)
- AC-11 `packages/core/src/guard/would_refuse.test.ts` — "is empty where none is kept"
- AC-14 `packages/core/src/guard/would_refuse.test.ts` — "counts those kept after an instant, and all of them where there is none"
- AC-3 `packages/core/src/guard/would_refuse.test.ts` — "keeps a tool name of exactly 120 characters whole, and the first 120 of a longer one"; "keeps a session id of exactly 200 characters whole, and the first 200 of a longer one" (review finding R-5)
- AC-8 `packages/core/src/guard/would_refuse.test.ts` — "lists 500 whole and says there are no more"; "lists the newest 500 of 501 and says there are more" (review finding R-6)

## Integration

The hook called with a payload, as a harness calls it, and the command line
run in a temporary project.

- AC-5 `packages/harness/src/hooks_monitor.test.ts` — "refuses a write to a protected file where no guard mode is named, and keeps no would-be refusal"
- AC-6 `packages/harness/src/hooks_monitor.test.ts` — "refuses the same write where the guard mode is named "enforce""
- AC-1, AC-2 `packages/harness/src/hooks_monitor.test.ts` — "lets a write to a protected file through, telling the agent it would have been refused and why"
- AC-3, AC-4 `packages/harness/src/hooks_monitor.test.ts` — "keeps the would-be refusal with its reason, tool, session, harness, run, phase and time"
- AC-1 `packages/harness/src/hooks_monitor.test.ts` — "lets a write to a file another agent reserved through, and keeps it"; "lets a second session write to a checkout held to one writer, and keeps it"; "keeps nothing for a write the guard would not have refused"
- AC-16 `packages/harness/src/hooks_monitor.test.ts` — "refuses again from the next write once the mode is changed back to "enforce""
- AC-15 `packages/harness/src/hooks_monitor.test.ts` — "still fails a phase whose gate fails"
- AC-17 `packages/harness/src/hooks_monitor.test.ts` — "is refused in %s mode, with nothing changed and nothing kept" (enforce, monitor); "is let through for a tool that only reads it"
- AC-8, AC-11 `apps/cli/src/cli_guard.test.ts` — "says the guard refuses, and that none was kept, in a project that names no mode"; "lists the would-be refusals newest first, each with its time, harness, tool and reason"
- AC-9 `apps/cli/src/cli_guard.test.ts` — "lists only those kept in the hours asked for"
- AC-10 `apps/cli/src/cli_guard.test.ts` — "refuses --hours %s, naming the range it accepts, and lists nothing" (0, 673, soon)
- AC-12 `apps/cli/src/cli_guard.test.ts` — "prints one versioned document for a script, each reason marked as text a session wrote"
- AC-14 `apps/cli/src/cli_brief.test.ts` — "says the guard refuses nothing, with the would-be refusals since the last brief"; "gives a script the mode and the count"; "says nothing of the guard in enforce mode, and gives a script the mode"
- AC-13 `apps/cli/src/cli_doctor.test.ts` — "says the guard refuses nothing in monitor mode, and how to have it refuse again"; "says nothing of the guard in enforce mode, and gives a script the mode"
- AC-19 `apps/cli/src/cli_guard.test.ts` — "marks a reason that was cut" (review finding R-6)
- AC-8 `apps/cli/src/cli_guard.test.ts` — "says there are more where more than 500 were kept" (review finding R-6)

Risks from the impact analysis that a test catches: the refactor changing a
refusal in enforce mode is held by the two enforce-mode tests above, which
compare the whole reply, and by the existing `hooks.test.ts`,
`hooks_checkout.test.ts` and `hooks_files.test.ts`, unchanged. The migration
is held by `store.test.ts`, which the build extends for the new table.

There are more integration tests than unit tests by count of files, because
the feature is mostly a change to what a hook replies; each criterion sits at
the lowest level that can prove it, and the record's rules (the cut, the
secret, the hours) are all proved at the unit level.

## End to end

None: no harness is driven. The hook tests call the same `handleHook` a
harness reaches through `lilcaddie hook`, and `cli_guard.test.ts` goes
through that command for its set-up. Whether a real harness shows the advice
to its model is not tested here and cannot be: it is named in the plan as
untried.

On the return from the security review: the secret in "keeps a reason without the secret that was in it" (AC-20) is now put together from two parts, so that no whole token stands in the source for a scanner to find; the test proves what it did. A scanner suppression with its reason was added to one line of `packages/shared/src/theme.test.ts`, a test outside this feature. No test was added, removed or weakened.
