# Gate evidence on the pull request — specification

## Summary

When a person or a CI job asks for it, lilcaddie puts evidence where the reviewer decides. The comment comes from the machine that holds the run's record. The status comes from the CI job, which judges the commit itself. The comment says what lilcaddie checked itself, what was set aside, who approved and what is still unchecked; the status lets a repository's merge rule require that lilcaddie's gates passed. Nothing is posted unless asked for.

In this document, "the summary" is the text of the comment, "the judged commit" is the commit the run's gates were last judged at, and "the head commit" is the newest commit of the pull request.

## Acceptance criteria

- **AC-1** WHEN evidence is asked to be posted for a run whose branch has an open pull request THE SYSTEM SHALL post one comment holding the summary on that pull request.
- **AC-2** WHEN the summary is written THE SYSTEM SHALL name each gate judged in the run with its last result: passed, failed, or could not be judged.
- **AC-3** WHEN the summary is written THE SYSTEM SHALL state the judged commit.
- **AC-4** WHEN the summary is written THE SYSTEM SHALL list each waiver in force in the run, giving what it covers, its reason, who recorded it, who confirmed it.
- **AC-5** WHEN the summary is written THE SYSTEM SHALL name who gave each approval the run has received.
- **AC-6** WHEN the summary is written for a run with an approval still waited for THE SYSTEM SHALL say that the approval has not been given.
- **AC-7** WHEN the summary is written THE SYSTEM SHALL list each phase of the loop the run has not passed.
- **AC-8** WHEN the summary is written THE SYSTEM SHALL give the head hash of the ledger at that moment.
- **AC-9** WHEN evidence is posted for a pull request that already carries lilcaddie's comment THE SYSTEM SHALL replace the text of that comment with the new summary.
- **AC-10** WHEN evidence has been posted any number of times for one pull request THE SYSTEM SHALL leave exactly one comment of its own on that pull request.
- **AC-11** WHEN a status is asked for in a CI job THE SYSTEM SHALL set one status on the commit that job judged, under one name that is the same for every job.
- **AC-12** WHEN a status is set for a judging in which every gate passed THE SYSTEM SHALL set it to success.
- **AC-13** WHEN a status is set for a judging in which a gate failed THE SYSTEM SHALL set it to failure.
- **AC-14** WHEN a status is set for a change that could not be judged THE SYSTEM SHALL set it to error.
- **AC-15** IF the head commit is not the judged commit THEN THE SYSTEM SHALL say in the summary that the evidence is for an earlier commit, naming both.
- **AC-16** WHEN the comment is posted from the machine that holds the record THE SYSTEM SHALL set no status on any commit.
- **AC-17** IF posting was not asked for THEN THE SYSTEM SHALL send nothing to GitHub that changes a pull request or a commit.
- **AC-18** IF a value in the summary has the shape of a known secret THEN THE SYSTEM SHALL replace that value with a marker before anything is sent.
- **AC-19** IF the branch has no open pull request THEN THE SYSTEM SHALL post nothing, say that no pull request was found, exit with a non-zero code.
- **AC-20** IF GitHub cannot be reached or refuses the request THEN THE SYSTEM SHALL say what failed with what to do next, exit with a non-zero code.
- **AC-21** IF the record holds no run THEN THE SYSTEM SHALL post nothing, say that there is no run to report, exit with a non-zero code.
- **AC-22** IF the summary would be longer than 60,000 characters THEN THE SYSTEM SHALL shorten its lists to fit, stating how many entries of each list were left out.
- **AC-23** WHEN a comment has been posted or replaced THE SYSTEM SHALL keep in the run's record that evidence was posted, naming the pull request with the judged commit.
- **AC-24** IF sending to GitHub failed THEN THE SYSTEM SHALL keep nothing in the run's record that says evidence was posted.
- **AC-25** WHEN evidence is posted THE SYSTEM SHALL leave the run's phase, its attempts, its gate results unchanged.
- **AC-26** IF the caller that asks for a comment or a status is an agent's process THEN THE SYSTEM SHALL refuse with an error saying that a person or a CI job must ask, sending nothing to GitHub.
- **AC-27** WHEN a run's gates are judged THE SYSTEM SHALL keep in the record the commit the working tree was at.
- **AC-28** WHEN a run's gates are judged THE SYSTEM SHALL keep in the record whether the working tree held changes that were not committed.
- **AC-29** IF the last judging of a run has no commit in the record THEN THE SYSTEM SHALL say in the summary that the judged commit is not known.
- **AC-30** IF the last judging of a run was of a working tree with changes that were not committed THEN THE SYSTEM SHALL say so in the summary.

## Non-goals

- Approving, merging or closing a pull request.
- Comments on lines of the change, or any review of the code.
- Hosts other than GitHub.
- The same summary on a ticket in an outside tracker.
- A signed statement of the evidence in a standard format.
- Changing which gates a run has, or what counts as passing.
- Any new outside package.

## Assumptions

- Posting is off unless asked for each time. There is no setting that turns it on for every run.
- Decided by the owner on 2026-12-18, after the investigation: the comment is posted from the machine that holds the run's record, and the status is set by the CI job for the commit it judged; a person or a CI job may ask, and an agent's process is refused; each judging records its commit from now on. AC-11 to AC-14 and AC-16 were reworded for this, keeping their numbers, and AC-26 to AC-30 were added.
- The comment and the status are asked for separately, so a repository can have one without the other.
- "Each waiver in force in the run" means each waiver that a gate of the run used the last time it was judged, not every waiver in the record.
- "Who gave each approval" is the name the record holds for it, which is the name the person gave or their user name, and a signing key's name where approvers are enrolled.
- "Each phase the run has not passed" is read from the loop as the run pinned it. Where that can no longer be read, the summary says the phases are not known.
- A waiver that awaits a person, or was refused or revoked, is not listed as in force; the summary gives a count of those.
- 60,000 characters is under GitHub's limit of 65,536 for a comment. A run is not expected to reach it; the criterion is there so that a very long record cannot make posting fail.
- The status is set on the commit the CI job judged only. A pull request whose head commit has not been judged by a job therefore has no lilcaddie status on its head, which a merge rule that requires the status reads as not passed.
- Nothing changes on a screen of lilcaddie's own, so `has_ui` is false. The comment is seen on GitHub's page.
- The summary is in English and in Markdown.

## Open questions

None.
