# Fuller proof on the page of a run — specification

## Summary

The page of a run shows what people did in it, as the run's record tells it: approvals, waivers and break-glasses, each with when it happened and what it was about. A failed check that only advises is shown as advice, and no longer makes its phase look failed, on the page of the run or in the bars of phases elsewhere.

Words used here:

- An _act_ is an approval of a phase, a waiver, a break-glass, or a protected change let through under a break-glass.
- A _waiver_ lets a finding of a check stand. In a run's record it is one an agent recorded in that run, which _waits_ until a person _confirms_ or _refuses_ it; one that was confirmed may be _revoked_ later.
- A _standing waiver_ is one a person recorded for every run. It belongs to no run, so no run's record holds it.
- A _break-glass_ is a person's permission, for a limited time, to change files the project protects.
- A check is _required_ where its phase cannot pass without it, and _advisory_ where it may fail and the work goes on.
- The _written words_ of an act are the note or reason its writer gave, and the files or paths it names. A record sent at the level `results` holds none.
- A phase _stands_ as passed, failed or under way. The _bars_ are the rows of phases on the Board, on Needs you and on a ticket.

## Acceptance criteria

What people did

- **AC-1** WHEN a person opens the page of a run whose record holds an approval THE SYSTEM SHALL show that approval with the phase it was given for.
- **AC-2** WHEN the page shows an act THE SYSTEM SHALL show when it happened, as the record gives it.
- **AC-3** WHEN the page shows an act THE SYSTEM SHALL show who did it, by the name the record gives.
- **AC-4** WHEN the record holds a waiver THE SYSTEM SHALL show it with the check it was for.
- **AC-5** WHEN the page shows a waiver THE SYSTEM SHALL say how it stands at the end of the record: waiting for a person, confirmed, refused or revoked.
- **AC-6** WHEN a person confirmed, refused or revoked a waiver THE SYSTEM SHALL show who did that, and when, with that waiver.
- **AC-7** WHEN the record holds a break-glass THE SYSTEM SHALL show it with the time until which it held.
- **AC-8** WHEN the record holds a protected change let through under a break-glass THE SYSTEM SHALL show that this happened.
- **AC-9** WHEN the page shows a waiver, a break-glass or a protected change let through THE SYSTEM SHALL name the phase the run was in when it was recorded, where the record tells it.
- **AC-10** WHEN the page shows more than one act THE SYSTEM SHALL list them in the order the record holds them.
- **AC-11** WHEN a record of the level `full` holds the written words of an act THE SYSTEM SHALL show them with that act, as plain text.
- **AC-12** WHEN a record of the level `results` holds an act THE SYSTEM SHALL say that the words people wrote were not sent.

What a record does not tell

- **AC-13** WHEN the record of a run holds no act THE SYSTEM SHALL say that it holds none.
- **AC-14** WHEN the page shows the acts of a run, or that there are none, THE SYSTEM SHALL say that standing waivers are not part of a run's record.
- **AC-15** IF the record the server holds can no longer be read THEN THE SYSTEM SHALL say that what people did is not known, and not that there was nothing.
- **AC-16** IF an act in a record lacks a field this needs or holds one of another kind THEN THE SYSTEM SHALL show the rest of the run without that field.
- **AC-17** IF a record holds more than 200 acts THEN THE SYSTEM SHALL show the latest 200 of them.
- **AC-18** IF a record holds more than 200 acts THEN THE SYSTEM SHALL say how many it holds in all.
- **AC-19** IF one written text of an act is longer than 2,000 characters THEN THE SYSTEM SHALL show its first 2,000 and say that it was cut.
- **AC-20** IF a break-glass names more than 20 paths THEN THE SYSTEM SHALL show the first 20 and say how many more there are.

Checks that only advise

- **AC-21** WHEN an advisory check failed THE SYSTEM SHALL mark it on the page of the run as advice that was not met, in words.
- **AC-22** WHEN an advisory check passed THE SYSTEM SHALL say on the page of the run that it is advisory.
- **AC-23** WHEN every required check of a phase's latest judging passed THE SYSTEM SHALL show the phase as passed on the page of the run, whatever its advisory checks gave.
- **AC-24** WHEN a required check of a phase's latest judging failed THE SYSTEM SHALL show the phase as failed.
- **AC-25** WHEN a bar shows a phase THE SYSTEM SHALL give it the standing the page of the run gives it.
- **AC-26** WHEN the page of a run says how many checks of a phase passed THE SYSTEM SHALL count the required ones, and the advisory ones apart.
- **AC-27** IF a record does not say whether a check is required THEN THE SYSTEM SHALL take it as required, as it does today.

Who may see it

- **AC-28** WHEN a person asks for a run THE SYSTEM SHALL give its acts to those who may see the runs of its checkout.
- **AC-29** IF a person who may not see the runs of a checkout asks for a run there THEN THE SYSTEM SHALL answer with status 404, as for a run that does not exist, changing nothing.

## Non-goals

- Approving, waiving, allowing or revoking anything from Clubhouse.
- Sending anything that a record does not hold today, standing waivers among it.
- Saying that an act counted, or that a signature on it is good: the server is not told who a project's approvers are.
- Showing the questions a person answered during a run, or that a person let changed rules stand (`repin`).
- Telling a check that could not be judged from one that failed.
- Matching acceptance criteria to tests.
- Showing acts on the Board, on Needs you, on a ticket or in a list of runs.

## Assumptions

- A standing waiver cannot be shown, so the page says that instead of saying that nothing was let past.
- The name of who acted is the one the checkout gave. The page does not match it to a person of Clubhouse.
- 200 acts, 2,000 characters and 20 paths are chosen here. A run seldom has more than a handful of acts. They keep one answer and one page small, for a record of at most 32 MiB and 20,000 events, as today.
- Answers of a run stay readable by a page from before this change, and this page reads a server from before it, saying then that what people did is not known.
- A record received before this change shows all of this too, because the page is made from the record that is held.

## Open questions

None.
