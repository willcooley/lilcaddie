# Notes that no longer match the code — tests

Three criteria are tested in the narrower reading the plan and the architecture (D-7) set out, not as spec.md words them; each is marked "narrowed" below, and both sides of each narrowing have a test.

## Unit

What a note names, from its scope and text alone (`packages/core/src/memory/drift.test.ts`, `namedIn`):

- AC-4 — "takes a path with forward slashes"; "takes a path between backticks, and one at the end of a sentence without its full stop"; "takes a path without the line number written after it"; "takes a folder, and a path that begins with a dot"; "names a path once however often the text holds it"
- AC-8 — "leaves out a path with a wildcard / a wildcard in one part / two dots / two dots inside / a leading slash / a home folder / a drive letter / a web address / a web address without a scheme"
- AC-3 — "takes the file of a path scope"; "takes a file at the root, which has no folder"; "takes no file from a scope of many files / a scope with a question mark / a scope that leaves the repository / the whole repository / a loop"
- AC-5 — "takes a name that ends in an extension the code map reads"; "takes no name with an extension the code map does not read"; "does not name the last part of a path a second time". Narrowed: "does not take the product Node.js / node.js / Next.js / Vue.js / D3.js / Three.js for a file"
- AC-6 — "takes a single name between backticks that looks like a name from code"; "names a symbol once however often the text holds it". Narrowed: "takes no symbol from a plain word / a word with one capital, at its start"; as written: "… a name in capitals / a name of two characters"
- AC-10 — "takes no symbol from a name with a space / a name with a hyphen / a name with a slash / a call with something in it"
- AC-11 — "takes no symbol from a name outside backticks / a name in double quotes"
- AC-7 — "takes the last part of a dotted name, with the first as its owner"; "takes a file name between backticks as a file, never as a dotted name"; "takes no symbol from a dotted name of three parts or a part of two characters"
- AC-16 — "takes nothing from a note that names nothing"
- AC-31 — "finishes at once on 2,000 characters of slashes, dots and backticks"

The words a person reads, from a hand-made report (`apps/cli/src/cli_doctor_drift.test.ts`, `driftFindings`):

- AC-20 — "says in one line how many notes were checked and that none has drifted"
- AC-27 — "says there were no notes to check"
- AC-18, AC-19, AC-21 — "reports a drifted note as a note, by its key and id, with what is gone and what to do"
- AC-14 — "words a bare file name and a symbol as what the code map does not have"
- AC-18 — "identifies a note without a key by the start of its text, cut to 80 characters"; "shows the whole text of a note of exactly 80 characters, with no mark that it was cut"
- AC-24 — "says how many more things a note names that are gone"
- AC-23 — "says how many more notes have drifted than are shown"
- AC-25 — "says symbols and bare file names were not checked when there is no code map"
- AC-26 — "says the code map is behind the files, and by how many"
- AC-28 — "prints a key, a text and a name without their control characters, each on one line"

The questions git may be asked (plan-audit F-3; `drift.test.ts`): "include which paths are ignored"; "still refuse" `status`, `config`, `clean`, `check-attr` and a refused option.

## Integration

The check against a real store, a real code map and real files (`packages/core/src/memory/drift.test.ts`, `noteDrift`):

- AC-1, AC-15 — "reports nothing when every file exists and every symbol is defined"
- AC-12 — "reports a path with a folder that is not on disk"
- AC-4 — "reports a path whose folder exists at the root, and not one whose first part does not"
- AC-3, AC-12 — "reports the file a note is tied to when it is gone, whatever its first part"
- AC-13 — "reports a file name without a folder that no mapped file has"
- AC-14 — "reports a symbol the code map does not define, by its exact name"
- AC-7, narrowed — "reports the last part of a dotted name only when the map defines the first"
- AC-17 — "reports a note once, with everything it names that is gone"
- AC-24 — "names the first 5 of 7 things gone and says there are 7"; "names all of exactly 5 things gone"
- AC-23 — "gives the first 20 of 21 drifted notes, oldest first, and says there are 21"; "gives all of exactly 20 drifted notes"
- AC-2 — "does not check a note that was retired or replaced"
- AC-27 — "says there were no notes to check"
- AC-30 — "writes no event, no row and no file"
- AC-26 — "says the map is behind when a mapped file changed on disk, and by how many"
- AC-8 — "does not stat a path outside the repository that a scope names"
- AC-9 — "does not report a missing path the repository’s ignore rules leave out"; "reports every missing path where there is no git repository"; "asks git about a path that begins with a hyphen as a path, not an option"
- AC-25 — "checks paths with a folder only, and says there is no map"
- AC-31 — "checks 1,000 notes of 2,000 characters against 10,000 symbols within 2 seconds", in a git repository with 1,000 missing paths, so the git call and the comparison with the disk are timed too (plan-audit F-4)

## End to end

The command, in a temporary project (`apps/cli/src/cli_doctor_drift.test.ts`, `lilcaddie doctor`):

- AC-29, AC-30 — "says nothing of notes in a project where nothing has been run, and creates no record"
- AC-20, AC-22 — "says the notes were checked and none has drifted"
- AC-12, AC-14, AC-19, AC-21, AC-22 — "lists a note that names a file and a symbol that are gone, and still ends as it does with nothing to fix"
- AC-21 — "gives the same finding as data with --json"
- AC-29 — "makes the check for an agent as for a person"
- AC-30 — "changes nothing in the record or the folder"

AC-32 is the guide: it is read in the verification phase, and no test reads it. Not tested: the 20,000-file limit on comparing the map with the disk (plan-audit F-2), which would need that many files.

## What the first run showed

Both files fail before any test runs, because the modules they import do not exist: `Cannot find module './drift.js'` and `Cannot find module './commands/note_drift.js'`.

## Second visit

The build phase sent the run back here for one wrong test, "changes nothing in the record or the folder" (AC-30, end to end). It read the record's last event with `lilcaddie ledger verify` before and after `doctor`, and that command records that it ran, so the two readings differed whatever `doctor` did. It now reads the last event's number from the record directly. No other test changed. With the feature built, the two files pass: 75 tests in `drift.test.ts`, 17 in `cli_doctor_drift.test.ts`.

## Third visit

The code review sent the work back (review.md R-1 to R-4). Four tests were added and none was changed:

- AC-7, R-1, integration (`drift.test.ts`) — "does not report a field of an interface or a property of a variable"; "still reports a missing member of a class, whose members the map holds"
- AC-8, R-3, unit (`drift.test.ts`) — "leaves out a path with a part made only of dots"
- AC-19, R-4, unit (`cli_doctor_drift.test.ts`) — "cuts a name of more than 120 characters, and says it was cut"

R-2 is code written twice and changes no behaviour, so it has no test of its own; the tests of the lookups cover it. All four new tests fail against the code as reviewed: 3 failed and 75 passed in `drift.test.ts`, 1 failed and 17 passed in `cli_doctor_drift.test.ts`.
