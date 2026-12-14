# Notes that no longer match the code — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-17 and AC-23 to AC-27 in a new module beside `packages/core/src/memory/memory.ts`, reached through `ProjectRecord`; AC-18 to AC-22 and AC-28 in the health check's findings (`apps/cli/src/commands/doctor.ts`); AC-29 and AC-30 follow from doctor being a command that reads and is given no engine; AC-32 in the guide. "A warning" is the verdict `note`, and its exit code is 0.
- spec.md against investigation.md, three rules narrowed. The investigation's reading of this repository's own notes, and of what notes commonly hold, shows that three rules as written would report ordinary words, against the idea's own "does not report a note for naming something that was never part of the code". The plan keeps each rule and narrows what it applies to; spec.md is not changed, and the audit lists these as deviations:
  - AC-5 (a bare file name): a name that is a product written like a file, such as `Node.js` or `Next.js`, is not a named file. A short fixed list holds them.
  - AC-6 (a single name between backticks): it is a named symbol only when it has the look of a name from code: a lower-case letter followed by a capital (`writeMemory`, `ProjectRecord`), an underscore, or `()` after it. A plain word between backticks (`replaces`, `main`, `pnpm`) is not.
  - AC-7 (two parts joined by a dot): the last part is looked up only when the map defines the first part. `console.log` and `process.env` are not this repository's, and `lib.cjs` between backticks is a file name (AC-5), which comes first.
- spec.md AC-26 against investigation.md: the map keeps no "newest change". Read as: a mapped file whose size or time on disk differs from what the map recorded, or that is gone from disk. Decided in the architecture phase.
- spec.md against impact.md: every risk is covered by a criterion or a task. Wrong reports: T-5 to T-9 and the narrowing above. A map that is out of date: T-13, T-14. Speed: T-11, T-12 (queries in chunks, one git call). Control characters: T-21. Writing nothing: T-16 (no refresh of the map). No git: T-10. A path outside the repository: T-6.
- research.md against investigation.md: OPT-1 fits, with one thing the research did not see: the helper that runs git answers only a fixed list of questions (`GIT_QUESTIONS` in `packages/core/src/orchestrator/worktree.ts`: `ls-files`, `diff`, `rev-parse`, `worktree`), and `check-ignore` is not among them. T-10 adds it. It reads and writes nothing; the list is a security boundary, so the security review looks at it.
- Names: "note" is a memory in force; "named file", "named symbol" and "drifted" as in spec.md; the new module calls the result a drift report.
- Unknowns carried forward: how often the symbol rule is right can only be told from more repositories; the verification reports every hit in this one.
- review.md, first visit: R-1 and R-2 are Important and are tasks T-31 and T-32 below.
- review.md R-3: done with R-1, as task T-33: a path with a part made only of dots is left out.
- review.md R-4: done with R-1, as task T-34: a printed name is cut to 120 characters.
- review.md R-5: left. A question git refuses whole errs toward reporting, and the line it produces is true.
- review.md R-6: left. The guide says file names without a folder are asked of the code map, and `lilcaddie index` clears it.
- review.md R-7: left. The disk decides whether a path exists, and its rule for case is the machine's.
- review.md R-8: left. Each limit would need tens of thousands of rows to test; tests.md says so.
- review.md R-9: left. One open for both findings would change `recordFinding`, which this work does not own.

## Approach

Three units. U-1 is the check itself, in core: taking names from a note's text is a pure function, and the lookups (disk, the map's tables, git) sit beside it and return a report with no words in it. U-2 turns a report into the health check's findings and owns every word a person reads. U-3 is the documents. U-2 depends on U-1's report type; U-3 depends on nothing and can be written at the same time as U-1. Inside U-1 the order is: what is taken from the text, what is left out, the lookups, then the limits.

## Work units

### U-1 The check

Files: `packages/core/src/memory/drift.ts`, `packages/core/src/memory/memory.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/project/record.ts`, `packages/core/src/index.ts`, `packages/core/src/memory/README.md`, `packages/core/src/codemap/codemap.ts`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Read every memory in force, oldest first, with a query of its own on `memories` (the condition `IS_ACTIVE` is exported from `memory.ts` for it, not written again) (`packages/core/src/memory/drift.ts`, `packages/core/src/memory/memory.ts`)
- [x] T-2 [AC-3] Take the file of a `path:` scope that holds no wildcard as a named file (`packages/core/src/memory/drift.ts`)
- [x] T-3 [AC-4] Take from the text each path with forward slashes whose first part exists at the repository's root (`packages/core/src/memory/drift.ts`)
- [x] T-4 [AC-5] Take from the text each file name without a folder that ends in an extension of `LANGUAGE_SPECS`, leaving out the product names (`packages/core/src/memory/drift.ts`)
- [x] T-5 [AC-6] [AC-10] [AC-11] Take as a named symbol a single name between backticks that has the look of a name from code (`packages/core/src/memory/drift.ts`)
- [x] T-6 [AC-8] Leave out a path with `*`, `..`, a leading `/`, `~` or drive letter, or inside a web address, before anything is looked up (`packages/core/src/memory/drift.ts`)
- [x] T-7 [AC-7] Take the last part of a dotted name between backticks as a named symbol, to be looked up only when the map defines the first part (`packages/core/src/memory/drift.ts`)
- [x] T-8 [AC-12] [AC-15] Report a named file with a folder that is not on disk, using `isInside` from `@lilcaddie/shared` before the disk is asked (`packages/core/src/memory/drift.ts`)
- [x] T-9 [AC-13] [AC-14] [AC-15] [AC-16] Report a bare file name no mapped file has, and a named symbol `code_symbols` does not hold by that exact name (`packages/core/src/memory/drift.ts`)
- [x] T-10 [AC-9] Add `ignoredPaths(root, paths)`, asking `git check-ignore` once for the paths that are missing, with `check-ignore` added to `GIT_QUESTIONS`; no git means nothing is ignored (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-11 [AC-31] Look symbols up in chunks on the indexed `name` column, one query per chunk for all notes together (`packages/core/src/memory/drift.ts`)
- [x] T-12 [AC-31] Read the mapped files once for all bare file names (`packages/core/src/memory/drift.ts`)
- [x] T-13 [AC-25] Say in the report that there is no code map when `indexed_files` is empty and the map was never built, checking paths with a folder only (`packages/core/src/memory/drift.ts`)
- [x] T-14 [AC-26] Count the mapped files whose size or time on disk differs from the map's row, or that are gone, and give the count in the report (`packages/core/src/memory/drift.ts`)
- [x] T-15 [AC-17] [AC-23] [AC-24] Give each drifted note once with at most 5 of the things gone and their total, and at most 20 notes with their total (`packages/core/src/memory/drift.ts`)
- [x] T-16 [AC-27] [AC-30] Return a report for no notes, writing no event and no row and not refreshing the map (`packages/core/src/memory/drift.ts`)
- [x] T-17 [AC-29] Offer the check as `noteDrift()` on `ProjectRecord`, which `openRecord` gives every caller alike (`packages/core/src/project/record.ts`)
- [x] T-18 [AC-29] Export the module from core's index (`packages/core/src/index.ts`)
- [x] T-19 [AC-32] Add the module to the memory folder's README (`packages/core/src/memory/README.md`)
- [x] T-31 [R-1] [AC-7] Report the last part of a dotted name only when the map holds a symbol whose container is the first part, so a field of an interface or a property of a variable is never reported (`packages/core/src/memory/drift.ts`)
- [x] T-32 [R-2] [AC-31] Export `chunks` from the code map and call it in place of the second copy (`packages/core/src/codemap/codemap.ts`, `packages/core/src/memory/drift.ts`)
- [x] T-33 [R-3] [AC-8] Leave out a path with a part made only of dots (`packages/core/src/memory/drift.ts`)

### U-2 The health check's findings

Files: `apps/cli/src/commands/note_drift.ts`, `apps/cli/src/commands/doctor.ts`, `apps/cli/src/commands/README.md`
Depends on: U-1

- [x] T-20 [AC-18] [AC-19] [AC-21] Turn a drift report into one finding of verdict `note`: each note by its key or the first 80 characters of its text, with its id, what it names that is gone, and one fix line saying how to correct and how to retire (`apps/cli/src/commands/note_drift.ts`)
- [x] T-21 [AC-28] Pass every piece of a note that is printed through `oneLine` from `@lilcaddie/shared` (`apps/cli/src/commands/note_drift.ts`)
- [x] T-22 [AC-20] [AC-27] Say in one `ok` line how many notes were checked and that none has drifted, or that there were none to check (`apps/cli/src/commands/note_drift.ts`)
- [x] T-23 [AC-14] [AC-25] [AC-26] Word a symbol as one "the code map does not define", and add the sentence for no code map or a code map behind the files (`apps/cli/src/commands/note_drift.ts`)
- [x] T-24 [AC-23] [AC-24] Say how many notes, and how many things in a note, there are beyond those shown (`apps/cli/src/commands/note_drift.ts`)
- [x] T-25 [AC-22] [AC-29] [AC-30] Add the findings in `examine` after `recordFinding`, only when the store file exists, closing the record on every path (`apps/cli/src/commands/doctor.ts`)
- [x] T-26 [AC-32] Add the file to the commands' README (`apps/cli/src/commands/README.md`)
- [x] T-34 [R-4] [AC-19] Cut a printed name to 120 characters, with a mark that it was cut (`apps/cli/src/commands/note_drift.ts`)

### U-3 Documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `site/run-graph.js`, `docs/ARCHITECTURE.md`
Depends on: none

- [x] T-27 [AC-32] Say in the guide what the check looks for, what it leaves out and what to do with a note it reports (`docs/GUIDE.md`)
- [x] T-28 [AC-32] Say the same in the viewer's guide, under how memory is kept (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-29 [AC-32] Regenerate the site's guide with `pnpm --filter @lilcaddie/viewer build` then `docs:site` (`site/docs.html`, `site/run-graph.js`)
- [x] T-30 [AC-32] Record in the architecture document that the check is built and what it does not do (`docs/ARCHITECTURE.md`)
