# Clubhouse: a checkout's record reaches the organisation's server — specification

## Summary

A developer links a checkout to the organisation's Clubhouse server. Once the
repository's owner has chosen how much may leave the machine, the record of
each run in that checkout is sent to the server, checked there, and listed on
a web page with a mark saying how far it can be trusted.

Words used here:

- **Record**: what lilcaddie kept about one run, up to the moment it was sent.
- **Level**: how much of a record may leave the machine. `off` sends nothing.
  `results` sends which phases ran, which checks passed or failed, who
  approved and when, with no text written by a person or an agent. `full`
  sends every event of the run: also its goal, evidence, decisions and notes.
  Evidence can hold a command line, a command's output and file names. No level
  sends the activity log, which holds the prompts given to agents and the
  calls they made.
- **Mark**: what the server says of a record it holds. `verified`: every event
  was recomputed from its content and agrees, and the linked checkout signed
  the whole. `signed`: the linked checkout signed it and its events follow one
  another, but content was held back, so the server cannot recompute them.
- **Administrator**: whoever holds the administrator key set at installation.
- **Reader**: whoever holds the reader key set at installation.

## Acceptance criteria

Linking a checkout

- **AC-1** WHEN an administrator asks for a link code for a named repository THE SYSTEM SHALL show a code that works once, within 15 minutes.
- **AC-2** IF a caller without the administrator key asks for a link code THEN THE SYSTEM SHALL refuse with status 401, creating no code.
- **AC-3** WHEN a person links a checkout with a valid code THE SYSTEM SHALL list that checkout on the server under its repository.
- **AC-4** IF a link code is unknown, used or older than 15 minutes THEN THE SYSTEM SHALL refuse the link with a message saying to ask for a new code, linking nothing.
- **AC-5** IF an agent tries to link a checkout THEN THE SYSTEM SHALL refuse, saying a person must do it.
- **AC-6** WHEN a checkout is linked THE SYSTEM SHALL keep its private key on the machine, sending only the public key.
- **AC-7** WHEN an administrator revokes a checkout THE SYSTEM SHALL refuse every later record from it with status 403.
- **AC-8** IF a caller without the administrator key tries to revoke a checkout THEN THE SYSTEM SHALL refuse with status 401, leaving the checkout linked.

Choosing what may leave

- **AC-9** IF a repository has no level chosen THEN THE SYSTEM SHALL send nothing from its checkouts.
- **AC-10** WHEN a person sets the repository's level THE SYSTEM SHALL keep it in a file that is shared with the repository.
- **AC-11** IF an agent tries to set the level THEN THE SYSTEM SHALL refuse, leaving the level as it was.
- **AC-12** IF the level is not `off`, `results` or `full` THEN THE SYSTEM SHALL send nothing, naming the three levels in its message.
- **AC-13** WHEN the level is `results` THE SYSTEM SHALL remove every text written by a person or an agent before the record leaves the machine.
- **AC-14** WHEN the level is `full` THE SYSTEM SHALL send every event of the run except the activity log.
- **AC-15** WHEN a person asks what would be sent for a run THE SYSTEM SHALL show exactly the content that would leave, sending nothing.
- **AC-16** WHEN a person asks what was sent THE SYSTEM SHALL list each record sent with its run, level, time, size and the server's answer.

Sending

- **AC-17** WHEN a run ends in a linked checkout whose level is not `off` THE SYSTEM SHALL send its record without being asked.
- **AC-18** WHEN a person asks to send a run that is still going THE SYSTEM SHALL send its record as it stands.
- **AC-19** IF the server cannot be reached THEN THE SYSTEM SHALL let the run carry on with the same result it would have had.
- **AC-20** IF a record could not be delivered THEN THE SYSTEM SHALL keep it waiting for the next attempt.
- **AC-21** WHEN records are waiting THE SYSTEM SHALL say how many on the checkout's status.
- **AC-22** WHEN the same record is received 10 times THE SYSTEM SHALL hold it once.
- **AC-23** WHILE sending, WHEN the server does not answer within 5 seconds THE SYSTEM SHALL stop waiting, measured at the checkout.

Receiving and checking

- **AC-24** WHEN a `full` record arrives whose events all agree with their content and whose signature is the linked checkout's THE SYSTEM SHALL mark it `verified`.
- **AC-25** WHEN a `results` record arrives whose events follow one another and whose signature is the linked checkout's THE SYSTEM SHALL mark it `signed`.
- **AC-26** IF any event in a record was changed, removed from between two others or put out of order THEN THE SYSTEM SHALL refuse the record with status 422, naming the first event that does not agree.
- **AC-27** IF a record's signature is missing or is not a linked checkout's THEN THE SYSTEM SHALL refuse it with status 403.
- **AC-28** IF a record is larger than 32 MiB or holds more than 20,000 events THEN THE SYSTEM SHALL refuse it with status 413.
- **AC-29** IF what arrives is not a record in the agreed format THEN THE SYSTEM SHALL refuse it with status 400.
- **AC-30** IF a later record of a run does not continue the one already held THEN THE SYSTEM SHALL refuse it with status 409, keeping the one it holds.
- **AC-31** IF a checkout sends more than 60 records in one minute THEN THE SYSTEM SHALL refuse the rest with status 429.
- **AC-32** WHEN a record from a linked checkout is refused THE SYSTEM SHALL keep the time, the checkout and the reason, without the record's content.
- **AC-33** WHEN the same file is checked by lilcaddie and by the server THE SYSTEM SHALL reach the same answer in both.

Looking

- **AC-34** WHEN a reader opens the page THE SYSTEM SHALL list each repository with its checkouts, the level each last sent and the time of the last record.
- **AC-35** WHEN a reader opens a checkout THE SYSTEM SHALL list its runs with each one's state, mark and time received.
- **AC-36** WHEN a reader opens a run THE SYSTEM SHALL show its phases and the result of each check.
- **AC-37** WHEN a mark is shown THE SYSTEM SHALL say beside it, in one plain sentence, what it does and does not prove.
- **AC-38** WHEN a reader asks to check a held record again THE SYSTEM SHALL recompute it from what is stored, showing the new answer.
- **AC-39** IF a held record no longer agrees with itself THEN THE SYSTEM SHALL show it as "not verified" in place of its earlier mark.
- **AC-40** WHEN a checkout's record was refused THE SYSTEM SHALL show the refusal with its reason on that checkout's page.
- **AC-41** WHEN text written by a person or an agent is shown THE SYSTEM SHALL show it as plain text that cannot run, set apart under the words "written by the agent or developer".
- **AC-42** IF a caller without the reader or the administrator key asks for any record or list THEN THE SYSTEM SHALL refuse with status 401, showing nothing of what is held.
- **AC-43** WHEN nothing has been received yet THE SYSTEM SHALL show how to link a checkout.
- **AC-44** WHEN the list holds 100 checkouts with 1,000 runs in total THE SYSTEM SHALL answer the page's request within 2 seconds, measured at the server.
- **AC-45** WHEN a person uses any page with the keyboard alone at 375 pixels wide THE SYSTEM SHALL let them reach every control.

Installing

- **AC-46** WHEN an administrator starts the supplied containers on a host with Docker THE SYSTEM SHALL serve the page, with its storage prepared, without a further step.
- **AC-47** IF the administrator key or the reader key is missing or shorter than 32 characters THEN THE SYSTEM SHALL refuse to start, naming the missing setting without showing its value.

## Non-goals

- Company sign-in, people, roles and projects (F-3). Two shared keys stand in
  until then, so everyone holding the reader key sees every repository.
- The proof page for a piece of work, and criteria matched to tests (F-4, F-5).
- Another tracker (F-6).
- Writing, accepting, approving or starting anything from the browser.
- Sending anything down to a checkout.
- Sending the activity log, documents or screenshots.
- A page that updates by itself: the reader refreshes.
- Saying that the work is good, or that a checkout's own developer could not
  have rebuilt its record before it was first sent.

## Assumptions

- `results` records carry the weaker mark `signed`. Each event's fingerprint
  covers its whole content, so a server that was not given the content cannot
  recompute it. The approved scope did not account for this. The owner chose
  this on 2026-12-15 over sending everything or nothing, and over changing how
  lilcaddie fingerprints events.
- The product document names a third level that adds prompts and commands. It is
  left out, since nothing in this slice shows them.
- A record is sent whole each time a run ends or a person asks, not event by
  event as it happens.
- One server serves one organisation, on a private network, behind HTTPS that
  the organisation provides.
- The limits 32 MiB and 20,000 events are those lilcaddie already keeps for an
  exported record. 15 minutes, 60 a minute, 5 seconds and 2 seconds are chosen
  here and are the owner's to change.

## Open questions

None.
