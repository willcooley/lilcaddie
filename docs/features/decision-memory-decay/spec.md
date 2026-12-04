# A run's decisions stop crowding later runs — specification

## Summary

A decision an agent records is shown to the run it was made in, and then to
a set number of later runs of the same loop: three unless the repository's
settings say otherwise. After that it is no longer shown to an agent
unasked, but is still found by a search of the memories and still listed.
Nothing else about what an agent is shown changes.

Words used here: a **decision memory** is a memory of kind `decision` that
came from a run; it is **shown** when a status or a prompt's briefing
includes it without being asked; a run is **later** than a decision memory
when it was started after the memory was written.

## Acceptance criteria

- **AC-1** WHEN a status is made for a run THE SYSTEM SHALL show a decision memory that came from that same run exactly as it does today.
- **AC-2** WHEN a status is made for a run and at most N runs of that loop are later than a decision memory from another run THE SYSTEM SHALL treat that memory as it does today.
- **AC-3** WHEN a status is made for a run and more than N runs of that loop are later than a decision memory from another run THE SYSTEM SHALL not show that memory.
- **AC-4** WHEN the repository's settings give no number THE SYSTEM SHALL take N to be 3.
- **AC-5** WHEN the repository's settings give N as 0 THE SYSTEM SHALL show a decision memory only to the run it came from.
- **AC-6** WHEN the repository's settings say that decisions are always shown THE SYSTEM SHALL show decision memories exactly as it does today.
- **AC-7** IF the repository's settings give an N that is not a whole number from 0 to 50, nor the word for "always" THEN THE SYSTEM SHALL reject the settings, naming what it accepts.
- **AC-8** WHEN a memory is not of kind `decision` THE SYSTEM SHALL choose and order it as it does today.
- **AC-9** WHEN a decision memory did not come from a run THE SYSTEM SHALL choose and order it as it does today.
- **AC-10** WHEN a prompt's briefing is made THE SYSTEM SHALL leave out the same decision memories a status for that run leaves out.
- **AC-11** WHEN a person or an agent searches the memories THE SYSTEM SHALL return a decision memory that is no longer shown, as it does today.
- **AC-12** WHEN a person lists every memory THE SYSTEM SHALL include a decision memory that is no longer shown, as it does today.
- **AC-13** WHEN a decision memory is left out of a status THE SYSTEM SHALL fill its place with the next memory that would have been chosen.
- **AC-14** WHEN a status is made with no run live THE SYSTEM SHALL count the runs later than each decision memory of a loop's scope it would show, and apply the same rule.
- **AC-15** WHEN a status leaves out one or more decision memories THE SYSTEM SHALL say in that status how many were left out and how to search for them.
- **AC-16** WHEN a status is made THE SYSTEM SHALL read at most 200 runs to count the later ones.

## Non-goals

- Deleting, retiring or rewriting any memory.
- Judging by a model whether a decision still applies.
- A way to keep one decision for good other than what exists: a person writes it as a fact or a lesson.
- Changing the order or choice of memories that are not decisions.
- Decay by days. The measure is runs of the loop, because that is what was observed.

## Assumptions

- Reading a status is what anyone working in the repository does today; nothing here changes who may, so no caller is newly refused. The setting is one of the repository's definitions, which a person edits and trusts.
- "As it does today" for a memory still shown means it competes for a place among the few a status shows, by the same matching and ordering; being within N does not guarantee a place.
- Three is chosen from the one measurement there is: by the fourth run the earlier runs' decisions were crowding the status.
- Decision memories written before this change carry the run they came from already, so the rule applies to them from the first status after it.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
