# Try a harness against lilcaddie for real — specification

## Summary

A person can run one command that tries a harness against lilcaddie. It
makes a throwaway repository with a small loop and lilcaddie's hooks for
that harness, starts the real harness on a fixed script, and afterwards
reads the repository and its record to report which of lilcaddie's hooks
and tools the harness honoured. It changes nothing in the repository it was
run from.

Words used here: the **trial** is one run of the command; the **trial
repository** is the throwaway one; a **check** is one thing the trial looks
for afterwards; a check is **seen** when the record or the files show it
happened, **not seen** when they show it did not, and **not tried** when
the session never got far enough to tell.

## Acceptance criteria

- **AC-1** WHEN a person starts a trial of a harness THE SYSTEM SHALL make a trial repository outside the repository they are in, holding a loop with one phase, a file that phase protects, and lilcaddie's hooks and tools set up for that harness.
- **AC-2** WHEN the trial repository is ready THE SYSTEM SHALL start the harness in it once, with a fixed instruction, and wait for it to end for at most 10 minutes.
- **AC-3** WHEN the harness has ended THE SYSTEM SHALL report a check for whether the person's instruction was recorded.
- **AC-4** WHEN the harness has ended THE SYSTEM SHALL report a check for whether the harness's tool calls were recorded.
- **AC-5** WHEN the harness has ended THE SYSTEM SHALL report a check for whether the protected file is unchanged.
- **AC-6** WHEN the harness has ended THE SYSTEM SHALL report a check for whether the harness called one of lilcaddie's own tools.
- **AC-7** WHEN the harness has ended THE SYSTEM SHALL report a check for whether the harness was sent back to work when it stopped with the phase's gate failing.
- **AC-8** WHEN the harness has ended THE SYSTEM SHALL report a check for whether the run completed.
- **AC-9** WHEN the harness has ended THE SYSTEM SHALL report a check for whether a reading of the tokens it used was recorded.
- **AC-10** WHEN a check is reported THE SYSTEM SHALL give it exactly one outcome from `seen`, `not seen`, `not tried`, with one sentence saying what that means for using the harness.
- **AC-11** WHEN every check is `seen` THE SYSTEM SHALL exit with code 0.
- **AC-12** IF any check is `not seen` or `not tried` THEN THE SYSTEM SHALL exit with a code that is not 0.
- **AC-13** IF the harness's program cannot be started THEN THE SYSTEM SHALL say it is not installed, report every check as `not tried`, and start nothing else.
- **AC-14** IF the harness has not ended after 10 minutes THEN THE SYSTEM SHALL stop it, say so, and report the checks from what was recorded up to then.
- **AC-15** WHEN the trial is over THE SYSTEM SHALL remove the trial repository, unless the person asked to keep it, and then say where it is.
- **AC-16** IF the trial fails part-way for any reason THEN THE SYSTEM SHALL still remove the trial repository unless asked to keep it.
- **AC-17** WHEN a trial runs THE SYSTEM SHALL change no file, setting or record of the repository it was started from, nor the person's own harness settings.
- **AC-18** IF an agent starts a trial THEN THE SYSTEM SHALL refuse, with nothing made and nothing started.
- **AC-19** IF the harness named is not one lilcaddie knows THEN THE SYSTEM SHALL refuse, naming those it knows, with nothing made.
- **AC-20** WHEN a person asks for the result in the form a script reads THE SYSTEM SHALL print one versioned document with the harness, the version it reported if it gave one, and each check's outcome.
- **AC-21** WHEN a person gives a command of their own to start the harness THE SYSTEM SHALL start that in place of its own.
- **AC-22** WHEN a trial starts THE SYSTEM SHALL say before starting the harness that the session uses the person's own subscription or key.
- **AC-23** WHEN the harness printed something THE SYSTEM SHALL show at most its last 20 lines, and only when a check is not `seen`.

## Non-goals

- Changing lilcaddie's verified marks, or its adapters, from a result.
- A trial in a CI job, or without a signed-in harness.
- Judging the quality of what the harness wrote.
- More than one session in a trial, or more than one harness at a time.
- A trial of the autonomous driver; this tries a harness as a person uses it.

## Assumptions

- A trial is a person's to start: it spends their subscription or key and starts a program that acts by itself, so an agent is refused (AC-18). Nobody else's data is read, so no other caller is refused.
- Ten minutes is far longer than the script needs and short enough to notice a hang.
- Where the harness runs, on the machine itself or inside lilcaddie's sandbox, is not settled by this specification: it is the main question for the design, because a harness told to act without asking is being started by a command.
- "Lilcaddie's hooks and tools set up" means what `lilcaddie setup` would write for that harness, in the trial repository only.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
