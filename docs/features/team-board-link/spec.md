# A piece of work names where it came from — specification

## Summary

Every piece of work in the queue records its source: local, or a GitHub
issue. A piece from an issue is a linked piece: it keeps the issue's name
and a hash of the issue's text as it was taken in, and one issue is named
by at most one piece. Wherever the queue is shown, a linked piece says
which issue it names.

Words used here: a **piece** is one piece of work in this machine's queue.
A **linked piece** is a piece whose source is `github`. An **issue name**
is `owner/name#number`. The **seen hash** is the SHA-256, as 64 lower-case
hexadecimal digits, of the issue's title and body as taken in.

## Acceptance criteria

- **AC-1** WHEN a piece is filed by a person at the command line THE SYSTEM SHALL record its source as `local` with no issue name and no seen hash.
- **AC-2** WHEN a piece is proposed by an agent THE SYSTEM SHALL record its source as `local` with no issue name and no seen hash.
- **AC-3** WHEN a queue recorded before this change is opened THE SYSTEM SHALL show every piece in it with the source `local`.
- **AC-4** WHEN the record of a piece's being added, written before this change, is read THE SYSTEM SHALL read its source as `local`.
- **AC-5** WHEN a piece is added with the source `github`, an issue name and a seen hash THE SYSTEM SHALL keep the issue name and the seen hash with the piece.
- **AC-6** WHEN a linked piece is added THE SYSTEM SHALL write its source, its issue name and its seen hash in the record of its being added.
- **AC-7** IF a piece is added naming an issue that another piece already names THEN THE SYSTEM SHALL refuse, naming the piece that has it, with nothing written.
- **AC-8** IF two additions naming one issue are made at the same moment THEN THE SYSTEM SHALL keep exactly one piece for that issue.
- **AC-9** IF a piece is added with a source that is neither `local` nor `github` THEN THE SYSTEM SHALL refuse, with nothing written.
- **AC-10** IF a piece is added with the source `github` and no issue name THEN THE SYSTEM SHALL refuse, with nothing written.
- **AC-11** IF a piece is added with the source `github` and no seen hash THEN THE SYSTEM SHALL refuse, with nothing written.
- **AC-12** IF a piece is added with the source `local` and an issue name or a seen hash THEN THE SYSTEM SHALL refuse, with nothing written.
- **AC-13** IF an issue name is not of the form `owner/name#number`, or is longer than 200 characters, THEN THE SYSTEM SHALL refuse the addition, with nothing written.
- **AC-14** IF a seen hash is not 64 lower-case hexadecimal digits THEN THE SYSTEM SHALL refuse the addition, with nothing written.
- **AC-15** WHEN a person lists the queue at the command line THE SYSTEM SHALL show, for each linked piece, the issue it names.
- **AC-16** WHEN the queue is printed as a document (`--json`) THE SYSTEM SHALL give, for each piece, its source and its issue name, the issue name being null for a local piece.
- **AC-17** WHEN an agent lists the queue THE SYSTEM SHALL say, for each linked piece, the issue it names.
- **AC-18** WHEN the dashboard's Work page shows a linked piece THE SYSTEM SHALL show the issue it names.
- **AC-19** WHEN the queue is listed anywhere THE SYSTEM SHALL show a local piece as it was shown before this change, with nothing added to say it is local.
- **AC-20** WHEN the record is checked for conformance THE SYSTEM SHALL report a piece whose source, issue name or seen hash differs from the record of its being added.
- **AC-21** WHEN the record is checked for conformance on a queue recorded before this change THE SYSTEM SHALL report nothing about a piece's source.
- **AC-22** WHEN the record's kinds of event are listed THE SYSTEM SHALL include one for a linked piece being looked at again, `work.synced`, carrying the piece's id and one of `changed`, `closed`, `reopened`.
- **AC-23** IF a record of a piece being looked at again carries anything but `changed`, `closed` or `reopened` THEN THE SYSTEM SHALL refuse to read it as one.
- **AC-24** IF an agent or a person at the command line files a piece THEN THE SYSTEM SHALL give them no way to name an issue for it.

## Non-goals

- Reading anything from GitHub, or starting any program to do so. A linked
  piece is added only by a test in this step.
- `lilcaddie work sync`, the board's setting, and taking issues in.
- Writing a `work.synced` event: this step makes the kind and the shape it
  is read by; the step that takes issues in writes it.
- A GitHub login on an approver, and who a claimant is.
- Claiming, keeping or releasing a piece across machines, and anything
  written on an issue.
- Closing a linked piece from a merged pull request.
- Any host but GitHub.

## Assumptions

- Who may read: anyone who can list the queue today, a person or an
  agent, sees a piece's source and issue name. Nothing here is secret: an
  issue name is the repository's own.
- Who may add a linked piece: in this step, nobody from outside the
  engine. No command and no agent tool takes an issue name (AC-24); the
  next step's sync is the first caller.
- The issue name is shown as text. No link is made from it and it is not
  opened, since this step knows nothing of where the repository is hosted
  beyond the word `github`.
- 200 characters is above the longest issue name GitHub can make (an
  owner of 39, a name of 100, `/`, `#` and the number).
- A seen hash is not shown to a person; it is kept and recorded.
- The owner agreed the team board's design on 2026-12-13 with the
  recommended answer to each of its four decisions, the three columns as
  one generated migration, and lilcaddie starting `gh` in later steps.

## Open questions

None.
