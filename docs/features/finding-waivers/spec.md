# Finding waivers — specification

## Summary

A finding a gate reports can be set aside by a waiver: a record of what it covers, the reason, and who decided. A gate no longer fails on a finding a waiver covers, and says what it set aside. An agent can waive only one finding or one rule in one file, and only for its own run until a person confirms it; anything wider is a person's own command. The owner can list every waiver and see which no longer match anything.

## Acceptance criteria

A "finding" is one thing a gate reports that has a rule, a file and the text of a line. A "waivable gate" is a gate that reports its findings one by one. A waiver's "scope" is one of four, from narrowest to widest: one finding (a rule, a file and the text of the line), one file (a rule in a file), a path (a rule in every file a path pattern matches), or everywhere (a rule in every file).

- **AC-1** WHEN a waiver in force covers a finding a waivable gate reports THE SYSTEM SHALL judge that gate as if the finding were not there.
- **AC-2** WHEN a gate sets findings aside under waivers THE SYSTEM SHALL say in that gate's result how many findings it set aside and which waivers covered them.
- **AC-3** WHEN a waivable gate reports a finding that no waiver in force covers THE SYSTEM SHALL fail the gate.
- **AC-4** WHEN an agent records a waiver whose scope is one finding, with a reason, during a live run THE SYSTEM SHALL keep a record of the gate, the scope, the reason, who recorded it, when, and the run.
- **AC-5** WHEN an agent records a waiver whose scope is one file, with a reason, during a live run THE SYSTEM SHALL keep the same record.
- **AC-6** IF an agent asks for a waiver whose scope is a path or everywhere THEN THE SYSTEM SHALL refuse, say that such a waiver takes a person's own command, and record no waiver.
- **AC-7** WHEN a waiver an agent recorded has not been confirmed by a person THE SYSTEM SHALL treat it as in force for the run it was recorded in and for no other run.
- **AC-8** WHEN a run holds a waiver an agent recorded that no person has confirmed or refused THE SYSTEM SHALL not complete that run, and SHALL name each such waiver in what it tells the agent.
- **AC-9** WHEN a person confirms a waiver an agent recorded, by their own command, THE SYSTEM SHALL treat it as in force for every run and record who confirmed it and when.
- **AC-10** WHEN a person refuses a waiver an agent recorded, by their own command, THE SYSTEM SHALL treat it as not in force for any run, keep its record, and record who refused it and when.
- **AC-11** WHEN a person records a waiver of any of the four scopes, with a reason, by their own command THE SYSTEM SHALL keep its record and treat it as in force for every run.
- **AC-12** WHEN a person revokes a waiver by their own command THE SYSTEM SHALL treat it as not in force for any run, keep its record, and record who revoked it and when.
- **AC-13** IF an agent tries to confirm, refuse, revoke, or record with a person's command, a waiver THEN THE SYSTEM SHALL refuse, say that the command is a person's, and change no waiver.
- **AC-14** IF a waiver's reason is shorter than 20 characters THEN THE SYSTEM SHALL refuse it, say how long a reason must be, and record no waiver.
- **AC-15** IF a waiver's reason is longer than 500 characters THEN THE SYSTEM SHALL refuse it, say the longest reason it takes, and record no waiver.
- **AC-16** IF an agent asks for a waiver when its run already holds 20 waivers it recorded THEN THE SYSTEM SHALL refuse, say that the run's limit of 20 is reached, and record no waiver.
- **AC-17** IF a waiver names a gate of the current phase that is not a waivable gate, or a gate the current phase does not have, THEN THE SYSTEM SHALL refuse it, name the gates of the phase that can be waived, and record no waiver.
- **AC-18** IF an agent asks for a waiver when no run is live THEN THE SYSTEM SHALL refuse and record no waiver.
- **AC-19** WHEN more than one waiver in force covers the same finding THE SYSTEM SHALL count the finding under the waiver with the narrowest scope.
- **AC-20** WHEN anyone asks for the list of waivers THE SYSTEM SHALL show, for each one, the gate, the scope, the reason, who recorded it, when, and whether it is in force, awaiting a person, refused or revoked.
- **AC-21** WHEN the list of waivers is shown THE SYSTEM SHALL mark each waiver in force that covered no finding the last time its gate was judged as matching nothing.
- **AC-22** WHEN a file's line that a one-finding waiver covers moves to another line number with its text unchanged THE SYSTEM SHALL still treat the finding as covered.

## Non-goals

- Changing what any scanner looks for, or how its own suppression comments work.
- Waiving a gate as a whole, or a gate that reports no findings one by one (a failing test run, a missing document, a missing approval).
- Waivers that end by themselves on a date.
- Showing or managing waivers in the dashboard.
- Refusing a wide waiver because a narrower one would have done: the order of scopes limits who may record which, and decides which waiver a finding is counted under.

## Assumptions

- An agent may record the two narrowest scopes (one finding, one file); a person may record all four. The idea said only "the narrowest kinds".
- An agent's waiver works at once in its own run, so the agent is not stopped mid-phase, and the run cannot complete until a person has confirmed or refused it. Reading the list is open to anyone, agent or person; it shows nothing that the repository's files and the gate results do not already show.
- A reason is between 20 and 500 characters, counted as the text is given. A run takes at most 20 waivers from agents.
- A waiver covers a finding by the rule's name, the file's path relative to the repository, and, for the narrowest scope, the text of the line with leading and trailing spaces removed.
- Which gates are waivable today is for the investigation to establish; the grep gate that wants its pattern absent is one. A gate that only reports a scanner's exit code is not waivable until it reports findings one by one.
- "Matching nothing" is judged from the most recent time the waiver's gate was judged in any run; a waiver whose gate has not been judged since it was recorded is not marked.
- A person's own command is told from an agent's the way the existing human-only commands are.

## Open questions

None.
