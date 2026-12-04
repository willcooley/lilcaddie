# The run's record travels with its commits — specification

## Summary

A person can have commits made during a run name that run, and can attach a
completed run's record to the repository's history so that it travels when
the history is pushed and fetched. Anyone with the history can then ask, for
a range of commits, which runs they claim and whether each run's record is
there, whole, complete and signed. Nothing is written to a commit or to the
history unless a person asked for it.

Words used here: a commit **claims** a run when its message carries the
run's id in the agreed line; a run's record is **attached** when it is kept
in the repository's history under the run's id; a record **names** a commit
when it lists that commit among those the run made.

## Acceptance criteria

- **AC-1** WHEN a person turns on claiming for a repository THE SYSTEM SHALL add to the message of each commit made while a run is live one line that names that run.
- **AC-2** WHEN a commit is made while no run is live THE SYSTEM SHALL leave its message as written.
- **AC-3** WHEN a commit's message already carries the line for the live run THE SYSTEM SHALL leave its message as written.
- **AC-4** WHEN a person turns on claiming in a repository that already has its own commit-message step THE SYSTEM SHALL keep that step running before its own.
- **AC-5** WHEN a person turns claiming off THE SYSTEM SHALL remove what it added and restore the repository's own commit-message step.
- **AC-6** IF an agent asks to turn claiming on or off THEN THE SYSTEM SHALL refuse, with nothing changed.
- **AC-7** WHEN adding the line fails for any reason THE SYSTEM SHALL let the commit go ahead with its message as written.
- **AC-8** WHEN a person attaches a completed run THE SYSTEM SHALL keep that run's record in the repository's history under the run's id, adding no file to any branch.
- **AC-9** WHEN a run is attached THE SYSTEM SHALL record in it the commits made since the run started, at most 500 of them.
- **AC-10** IF more than 500 commits were made since the run started THEN THE SYSTEM SHALL refuse to attach, naming the limit, with nothing written.
- **AC-11** IF the run named is not completed THEN THE SYSTEM SHALL refuse to attach, saying its status, with nothing written.
- **AC-12** IF an agent asks to attach a run THEN THE SYSTEM SHALL refuse, with nothing written.
- **AC-13** WHEN a run is attached a second time THE SYSTEM SHALL replace what was kept for it with the record as it is now.
- **AC-14** WHEN a run is attached THE SYSTEM SHALL print the one command that sends attached records to a remote.
- **AC-15** WHEN a person asks to verify a range of commits THE SYSTEM SHALL list each commit in the range that claims a run, with the run it claims and one outcome.
- **AC-16** WHEN a claimed run's record is attached, its history verifies, the run is completed, its approvals are signed by approvers the repository has enrolled, and it names the commit THE SYSTEM SHALL give the outcome `verified`.
- **AC-17** IF a claimed run has no record attached THEN THE SYSTEM SHALL give the outcome `missing`.
- **AC-18** IF a claimed run's attached record does not verify, is not of that run, or is of a run that is not completed THEN THE SYSTEM SHALL give the outcome `invalid`, with the reason.
- **AC-19** IF a claimed run's record verifies and does not name the commit THEN THE SYSTEM SHALL give the outcome `unnamed`.
- **AC-20** WHEN every listed commit is `verified` THE SYSTEM SHALL exit with code 0.
- **AC-21** IF any listed commit is `missing` or `invalid` THEN THE SYSTEM SHALL exit with a code that is not 0.
- **AC-22** WHEN the only other outcomes are `unnamed` THE SYSTEM SHALL exit with code 0 unless the person asked for strictness, and with a code that is not 0 when they did.
- **AC-23** WHEN a commit in the range claims no run THE SYSTEM SHALL count it as unclaimed and not fail for it.
- **AC-24** WHEN a person asks for the verification in the form a script reads THE SYSTEM SHALL print one versioned document, with each reason marked as text the record supplied.
- **AC-25** IF the range holds more than 1,000 commits THEN THE SYSTEM SHALL refuse the request, naming the limit, and verify nothing.
- **AC-26** IF the range is not one the repository can resolve THEN THE SYSTEM SHALL refuse the request, saying so, and verify nothing.
- **AC-27** IF an attached record is larger than 32 megabytes THEN THE SYSTEM SHALL give the outcome `invalid` without reading it whole.
- **AC-28** WHEN verifying THE SYSTEM SHALL change nothing in the repository or in its own record.

## Non-goals

- Requiring every commit to claim a run.
- Pushing or fetching: lilcaddie prints the command and a person runs it.
- Carrying prompts, conversations or the code map.
- Comments on a pull request, or any call to a code host.
- Rewriting existing commits to add a claim.
- Recognising a commit that was rebased or squashed after its run: it is `unnamed`, and whether that fails is the person's choice (AC-22).

## Assumptions

- Verifying reads only: anyone who can read the repository may do it, on any machine with the history, so no caller is refused it. Turning claiming on or off and attaching write to the repository, and are a person's to do (AC-6, AC-12).
- A claim is the commit's own word. What makes it more than that is the record naming the commit (AC-16, AC-19).
- "Approvers the repository has enrolled" means the approvers in the repository's definitions at the commit being verified from, as today's bundle verification reads them. Where none is enrolled, an unsigned approval is reported as it is today and the outcome says so in its reason; it is not `verified`.
- 500 commits to a run, 1,000 commits to a range and 32 megabytes to a record are the limits; the last is the one a record exported to a file already has. Each is far above what a run or a pull request holds.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
