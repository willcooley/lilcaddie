# Notes that no longer match the code — specification

## Summary

The health check (`lilcaddie doctor`) gains one check. It reads every note lilcaddie would hand to a session, finds the files and symbols each one names, and reports the notes that name a file that is no longer in the repository or a symbol the code map no longer defines. For each it says which note, what it names, and how to correct or retire it. It changes nothing.

In this document a **note** is an approved note about the application or a memory, in force (not retired, not replaced). A **named file** is a path the note is tied to or writes in its text. A **named symbol** is a name the note writes as code. A note has **drifted** when a named file or a named symbol is gone.

## Acceptance criteria

What is checked:

- **AC-1** WHEN the health check runs THE SYSTEM SHALL check every note in force.
- **AC-2** WHEN the health check runs THE SYSTEM SHALL NOT check a note that was retired or replaced.
- **AC-3** WHEN a note is tied to one file THE SYSTEM SHALL treat that file as a named file.
- **AC-4** WHEN a note's text holds a path from the repository's root, with forward slashes, whose first part is a file or folder at the root, THE SYSTEM SHALL treat it as a named file.
- **AC-5** WHEN a note's text holds a file name without a folder, ending in an extension of a language the code map reads, THE SYSTEM SHALL treat it as a named file.
- **AC-6** WHEN a note's text holds a single name between backticks, made of letters, digits and underscores, with at least one lower-case letter, at least three characters long, optionally followed by `()`, THE SYSTEM SHALL treat it as a named symbol.
- **AC-7** WHEN a note's text holds a name of two such parts joined by one dot between backticks THE SYSTEM SHALL treat the last part as a named symbol.

What is not checked:

- **AC-8** WHEN a path in a note holds `*`, starts with `/`, `~` or a drive letter, holds `..`, or is part of a web address THE SYSTEM SHALL NOT treat it as a named file.
- **AC-9** WHEN a path in a note is one the repository's ignore rules leave out THE SYSTEM SHALL NOT treat it as a named file.
- **AC-10** WHEN text between backticks holds a space, a slash or a hyphen THE SYSTEM SHALL NOT treat it as a named symbol.
- **AC-11** WHEN a note's text holds a name outside backticks THE SYSTEM SHALL NOT treat it as a named symbol.

What is reported:

- **AC-12** WHEN a named file with a folder does not exist in the repository THE SYSTEM SHALL report the note as drifted, naming the file.
- **AC-13** WHEN a named file without a folder matches no file of that name anywhere in the code map THE SYSTEM SHALL report the note as drifted, naming the file.
- **AC-14** WHEN the code map defines no symbol with a named symbol's name THE SYSTEM SHALL report the note as drifted, naming the symbol and saying that the code map does not define it.
- **AC-15** WHEN every named file of a note exists and every named symbol is defined THE SYSTEM SHALL NOT report the note.
- **AC-16** WHEN a note names nothing THE SYSTEM SHALL NOT report the note.
- **AC-17** WHEN a note has drifted in more than one thing THE SYSTEM SHALL report the note once, with everything it names that is gone.
- **AC-18** WHEN a drifted note is reported THE SYSTEM SHALL show what identifies the note to a person: its key when it has one, otherwise the start of its text, cut to 80 characters.
- **AC-19** WHEN one or more notes are reported THE SYSTEM SHALL say how a note is corrected and how it is retired.
- **AC-20** WHEN no note has drifted THE SYSTEM SHALL say in one line how many notes were checked and that none has drifted.
- **AC-21** WHEN one or more notes have drifted THE SYSTEM SHALL mark the check as a warning.
- **AC-22** WHEN one or more notes have drifted and nothing else is wrong THE SYSTEM SHALL end the health check with the exit code it has for warnings today.

Limits and failures:

- **AC-23** IF more than 20 notes have drifted THEN THE SYSTEM SHALL report the first 20, oldest first, and say how many there are in all.
- **AC-24** IF a drifted note names more than 5 things that are gone THEN THE SYSTEM SHALL name the first 5 and say how many there are in all.
- **AC-25** IF the repository has no code map THEN THE SYSTEM SHALL check named files with a folder only, and say that symbols and bare file names were not checked because there is no code map.
- **AC-26** IF the code map is older than the newest change it knows of THEN THE SYSTEM SHALL say so beside anything it reports from the map.
- **AC-27** IF there are no notes in force THEN THE SYSTEM SHALL say that there were no notes to check.
- **AC-28** IF a name or a path taken from a note holds a control character THEN THE SYSTEM SHALL print it without that character.

Who may do it:

- **AC-29** WHEN anyone who may run the health check runs it THE SYSTEM SHALL make this check, for a person and for an agent alike.
- **AC-30** WHEN the check runs THE SYSTEM SHALL change no note, no memory, no record of the ledger and no file.

Speed:

- **AC-31** WHEN the check runs on 1,000 notes of 2,000 characters each against a code map of 10,000 symbols THE SYSTEM SHALL finish it within 2 seconds, measured in the process that runs the health check on the machine the tests run on.

Documents:

- **AC-32** WHEN a person reads the guide's account of the health check THE SYSTEM SHALL show what this check looks for, what it does not, and what to do with a note it reports.

## Non-goals

- Correcting, retiring or marking a note. The check reports; a person decides.
- Judging whether what a note says about an existing place is still true.
- Notes kept by a harness outside lilcaddie.
- The repository's own documents (the guide, the READMEs).
- Changing what a session is shown at its start, or what `memory_recall` answers.
- A check of this kind in the MCP tools or the viewer.

## Assumptions

- The check is a warning, never a failure: a drifted note is something to look at, and a name the map does not define may never have been a symbol.
- A named symbol is reported when the map defines it nowhere. lilcaddie does not know whether it was once defined; the report's words say "the code map does not define it", not "it was removed". Names in capitals and underscores only (codes and constants such as `E_NOT_FOUND`) are left out by AC-6, because most of those in notes are codes that were never symbols.
- A symbol is looked for in the whole map, not only in the file the note names, since a function that moved to another file has not made the note wrong enough to report.
- A path is taken from the text with or without backticks; a symbol only between backticks.
- "Oldest first" in AC-23 is by when the note was written.
- There is no caller who may run the health check and may not see this check: it reads what the health check already may read, and AC-30 holds for every caller. So no criterion refuses a caller.
- The largest input is every note in force; a note's text is already limited where it is written. The numbers in AC-31 are several times this repository's own.
- `has_ui` is false: the health check prints text in a terminal and no screen of the viewer changes.

## Open questions

None.
