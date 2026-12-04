# Monitor mode for hooks — specification

## Summary

A person can put a repository into monitor mode. In monitor mode the guard on
an agent's actions refuses nothing: each action it would have refused goes
ahead, the agent is told so, and a would-be refusal is kept on the record. A
person can list the would-be refusals, and is told the repository is in
monitor mode wherever they check on it.

## Acceptance criteria

- **AC-1** WHEN the repository's settings name the guard mode `monitor` THE SYSTEM SHALL let through every action the guard would have refused.
- **AC-2** WHEN the guard lets an action through in monitor mode THE SYSTEM SHALL tell the agent that the action would have been refused, with the reason a refusal would have given.
- **AC-3** WHEN the guard lets an action through in monitor mode THE SYSTEM SHALL keep a would-be refusal on the record, with the reason, the tool, the session, the harness, the run, the phase and the time.
- **AC-4** WHEN a would-be refusal is kept THE SYSTEM SHALL mark it so that it is told apart from a refusal that was enforced.
- **AC-5** WHEN the repository's settings name no guard mode THE SYSTEM SHALL refuse as it does today.
- **AC-6** WHEN the repository's settings name the guard mode `enforce` THE SYSTEM SHALL refuse as it does today.
- **AC-7** IF the repository's settings name a guard mode that is neither `enforce` nor `monitor` THEN THE SYSTEM SHALL reject the settings, naming the two values it accepts.
- **AC-8** WHEN a person asks for the would-be refusals THE SYSTEM SHALL list them newest first, each with its time, harness, tool and reason.
- **AC-9** WHEN a person asks for the would-be refusals of the last N hours THE SYSTEM SHALL list only those kept in that time, for N from 1 to 672.
- **AC-10** IF a person asks for the would-be refusals of fewer than 1 hour or more than 672 hours THEN THE SYSTEM SHALL refuse the request, naming the range it accepts, and list nothing.
- **AC-11** WHEN a person asks for the would-be refusals and none is kept THE SYSTEM SHALL say that none is kept.
- **AC-12** WHEN a person asks for the would-be refusals in the form a script reads THE SYSTEM SHALL print them as one versioned document, with each reason marked as text a session wrote.
- **AC-13** WHEN a person checks the repository's setup in monitor mode THE SYSTEM SHALL say that the guard refuses nothing.
- **AC-14** WHEN a person catches up on the repository in monitor mode THE SYSTEM SHALL say that the guard refuses nothing, with the number of would-be refusals since the last catch-up.
- **AC-15** WHEN a phase's gates are judged in monitor mode THE SYSTEM SHALL judge them as it does in enforce mode.
- **AC-16** WHEN the guard mode is changed from `monitor` to `enforce` THE SYSTEM SHALL refuse from the next action the guard judges.
- **AC-17** IF an agent's action would change the guard mode THEN THE SYSTEM SHALL refuse it in both modes, with nothing changed.
- **AC-18** WHEN a reason is kept in a would-be refusal THE SYSTEM SHALL keep at most 2,000 characters of it.
- **AC-19** IF a reason is longer than 2,000 characters THEN THE SYSTEM SHALL keep its first 2,000 characters and mark it as cut.
- **AC-20** WHEN a reason is kept in a would-be refusal THE SYSTEM SHALL remove secrets from it as it does from every other recorded text.

## Non-goals

- Judging whether a would-be refusal was right or wrong.
- Turning a would-be refusal into a test case automatically.
- Softening the gates that end a phase.
- A mode an agent can choose, or a mode set for one session only.
- A mixed mode that refuses some kinds of action and warns on others.
- Showing would-be refusals on the web viewer's pages.

## Assumptions

- Anyone who can read the repository's record may list the would-be refusals: it is the same record every other read command shows, on the person's own machine. So there is no caller who is refused the list.
- The guard mode is a setting of the repository, kept with its other settings, which a person edits. No command sets it.
- With the guard's hooks not installed there is nothing to monitor; monitor mode changes what an installed guard does and nothing else.
- The guard's refusal of a change to lilcaddie's own definitions and settings stays enforced in monitor mode (AC-17), because otherwise an agent in enforce mode could switch itself to monitor.
- A person sees the change in a terminal only. No page of the web viewer changes, so `has_ui` is false.
- 672 hours is the limit the daily report already uses.

## Open questions

None.
