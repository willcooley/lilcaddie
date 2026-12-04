# A gate that judges the pull request — specification

## Summary

lilcaddie ships a gate a person can put in a loop's phase. It asks the code
host's command-line tool about the pull request of the branch being worked
on, and passes only when that pull request is open or merged, has no failing
or unfinished check, no reviewer asking for changes and no conflict. When it
fails it says what to look at. It changes nothing on the code host.

Words used here: the **pull request** is the one the code host's tool finds
for the current branch; a check is **failed** when it failed or was
cancelled, **unfinished** when it is queued or running, and otherwise
**passed** or skipped.

## Acceptance criteria

- **AC-1** WHEN the pull request is open, every check passed or was skipped, no reviewer asks for changes and it has no conflict THE SYSTEM SHALL pass the gate, naming the pull request's number and address.
- **AC-2** WHEN the pull request is merged THE SYSTEM SHALL pass the gate, saying it is merged.
- **AC-3** IF the branch has no pull request THEN THE SYSTEM SHALL fail the gate, saying none exists for this branch.
- **AC-4** IF the pull request is closed without being merged THEN THE SYSTEM SHALL fail the gate, saying so.
- **AC-5** IF one or more checks failed THEN THE SYSTEM SHALL fail the gate, naming at most 10 of them with the address of each and the count of the rest.
- **AC-6** IF no check failed and one or more are unfinished THEN THE SYSTEM SHALL fail the gate, saying they are still running and naming at most 10 of them.
- **AC-7** WHEN the loop sets a wait and checks are unfinished THE SYSTEM SHALL ask again every 30 seconds until none is unfinished or the wait is over.
- **AC-8** IF the wait set is not a whole number of minutes from 0 to 30 THEN THE SYSTEM SHALL fail the gate without asking the code host, saying a person must fix the loop.
- **AC-9** IF a reviewer asks for changes THEN THE SYSTEM SHALL fail the gate, saying so and how to read the review.
- **AC-10** WHEN the loop requires an approving review and none has been given THE SYSTEM SHALL report the gate as one it could not judge, saying it waits for a reviewer.
- **AC-11** IF the pull request conflicts with its base THEN THE SYSTEM SHALL fail the gate, saying the branch must be brought up to date.
- **AC-12** WHEN the pull request is a draft and the loop does not allow drafts THE SYSTEM SHALL fail the gate, saying it is a draft.
- **AC-13** WHEN the pull request has no checks at all THE SYSTEM SHALL pass on the other conditions, unless the loop requires checks, and then fail saying none ran.
- **AC-14** IF the code host's tool cannot be started THEN THE SYSTEM SHALL report the gate as one it could not judge, naming the tool and saying lilcaddie does not install it.
- **AC-15** IF the tool answers that it is not signed in THEN THE SYSTEM SHALL report the gate as one it could not judge, saying a person must sign in.
- **AC-16** IF the tool's answer cannot be read THEN THE SYSTEM SHALL report the gate as one it could not judge, with at most the last 15 lines of what it printed.
- **AC-17** WHEN the gate names a check THE SYSTEM SHALL show its name on one line, cut to 200 characters.
- **AC-18** WHEN the gate is judged THE SYSTEM SHALL record as evidence the pull request's number, address and head commit, and how many checks passed, failed and are unfinished.
- **AC-19** WHEN the gate is judged THE SYSTEM SHALL run only the two commands the loop gives it, or the two it runs by default, both of which only read.
- **AC-20** WHEN any flow is installed THE SYSTEM SHALL install this gate with it.
- **AC-21** WHEN the tool prints other lines around its answer THE SYSTEM SHALL read the answer and ignore them.

## Non-goals

- Opening, updating, merging or commenting on a pull request.
- A phase in the shipped flows that uses the gate.
- Reading the text of a review or a check's log into the run.
- Any code host's interface but through a command the loop names.
- Waiting longer than 30 minutes inside one judgement.

## Assumptions

- A gate is judged for whoever advances the run, as every gate is; nothing here adds a caller who could be refused. The commands are part of the loop file, which a person trusts.
- "Could not judge" is the outcome lilcaddie already has for a gate that cannot be evaluated; what the run does then is the existing policy.
- A cancelled check counts as failed: it did not pass, and waiting will not change it.
- An unfinished check with no wait set fails the gate as work not yet ready, so that the agent tries again later; this spends an attempt, which a wait avoids.
- The defaults are GitHub's `gh pr view` and `gh pr checks`, read in their own help today.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
