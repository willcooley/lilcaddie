# Edit-time checks — specification

## Summary

Straight after an agent changes files during a run, it is told what the
current phase's quick checks found in those files. Being told uses none of
the phase's attempts and none of the run's gate evaluations. The full checks
are judged when the session pauses and when the agent advances, as before.

## Acceptance criteria

- **AC-1** WHEN an agent's file-changing tool call completes during a live run whose current phase has an exit gate marked as a quick check THE SYSTEM SHALL run that quick check on the files that tool call changed.
- **AC-2** WHEN a quick check finds a problem in the changed files THE SYSTEM SHALL tell the agent, in the reply to that tool call, the name of the check and the message the check gave.
- **AC-3** WHEN every quick check finds nothing in the changed files THE SYSTEM SHALL add nothing about quick checks to the reply to that tool call.
- **AC-4** WHEN quick checks run THE SYSTEM SHALL leave the phase's attempt count unchanged.
- **AC-5** WHEN quick checks run THE SYSTEM SHALL leave the run's count of gate evaluations unchanged.
- **AC-6** WHEN quick checks run THE SYSTEM SHALL leave the run in the same phase with the same status.
- **AC-7** WHEN a quick check finds a problem THE SYSTEM SHALL record in the run's history which check ran, which files it was given and what it found.
- **AC-8** WHEN the session pauses or the agent advances after quick checks passed THE SYSTEM SHALL judge every exit gate of the phase in full, as it does where no quick check ran.
- **AC-9** WHEN the current phase has an exit gate that is not marked as a quick check THE SYSTEM SHALL not run that gate after a file change.
- **AC-10** IF no run is live THEN THE SYSTEM SHALL run no quick check after a file change.
- **AC-11** IF the completed tool call changed no file inside the repository THEN THE SYSTEM SHALL run no quick check.
- **AC-12** IF a quick check does not finish within 5 seconds, measured from its start on the machine running the hook, THEN THE SYSTEM SHALL stop waiting for it and tell the agent only that the named check did not finish in time.
- **AC-13** IF a quick check fails to run at all THEN THE SYSTEM SHALL let the tool call's reply through without a quick-check finding.
- **AC-14** IF one tool call changed more than 50 files THEN THE SYSTEM SHALL give the quick checks the first 50, in path order, and tell the agent how many were left out.
- **AC-15** IF the text quick checks would add to one reply is longer than 4,000 characters THEN THE SYSTEM SHALL shorten it to 4,000 characters and say that it was shortened.
- **AC-16** WHEN a loop definition marks as a quick check a kind of gate that cannot be judged from a list of files THE SYSTEM SHALL refuse the definition when it is loaded, naming the gate.
- **AC-17** WHEN the guard is in monitor mode THE SYSTEM SHALL run quick checks and tell the agent exactly as it does in enforce mode.
- **AC-18** WHEN a quick check reports a problem THE SYSTEM SHALL let the file change stand.

## Non-goals

- Refusing or undoing an edit.
- Running slow or whole-change checks (test suites, scanners, a browser) after an edit.
- Changing how many attempts a phase has, or when the full gates are judged.
- New kinds of check.
- Marking any shipped flow's gates as quick checks beyond what is needed to show the feature working in one flow.

## Assumptions

- Who may mark a gate as a quick check: whoever may change a loop definition, which a person must trust before it takes effect. Quick checks read the changed files and the run's record; they change no stored data other than the history entry in AC-7, which the system itself writes.
- "Changed files" are the files the harness reports for the tool call. A shell command that changes files is not seen, as with the existing guard.
- A harness whose hook cannot add text to a tool call's reply gets no quick-check text; nothing else changes for it.
- A history entry is written only when a check finds something or times out, so a run with many clean edits does not fill its history.
- The limits (5 seconds, 50 files, 4,000 characters) are fixed, not settings.

## Open questions

None.
