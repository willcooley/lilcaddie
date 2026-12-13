# Notes that no longer match the code — architecture

## Approach

One new module in core, beside the memory code, answers one read-only question: which notes in force name a file or a symbol that is gone. It has two halves. The first is pure: given a note's scope and text, return the paths, bare file names and symbols it names. The second looks those up, in the cheapest place that knows the answer: the disk for a path with a folder, the code map's `indexed_files` for a bare file name, `code_symbols` for a symbol, and git for whether a missing path is one the ignore rules leave out. The result is a report of data only. The command line turns the report into one finding of the health check, and owns every word. Nothing is stored and nothing is written; the check is reached through `ProjectRecord`, the read-only face of the store that doctor already uses.

## Components

- `packages/core/src/memory/drift.ts` — `namedIn(scope, text)` (pure), `noteDrift(conn, root)` and the `DriftReport` types. New.
- `packages/core/src/memory/memory.ts` — exports `IS_ACTIVE`, the one condition for "in force". Changed.
- `packages/core/src/orchestrator/worktree.ts` — `ignoredPaths(root, paths)`; `check-ignore` joins `GIT_QUESTIONS`. Changed.
- `packages/core/src/project/record.ts` — `ProjectRecord.noteDrift()`. Changed.
- `packages/core/src/index.ts` — exports the module. Changed.
- `apps/cli/src/commands/note_drift.ts` — `driftFindings(report)`: the report as findings. New.
- `apps/cli/src/commands/doctor.ts` — `examine` asks the record for the report when a store exists. Changed.
- `packages/core/src/memory/README.md`, `apps/cli/src/commands/README.md`, `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `docs/ARCHITECTURE.md` — say what the check does. Changed. `site/docs.html` and `site/run-graph.js` — regenerated.

The report:

```ts
interface Gone {
  readonly what: 'file' | 'symbol';
  readonly name: string;
}
interface DriftedNote {
  readonly id: MemoryId;
  readonly key: string | null;
  readonly content: string;
  readonly gone: readonly Gone[]; // at most 5
  readonly goneTotal: number;
}
interface DriftReport {
  readonly checked: number;
  readonly drifted: readonly DriftedNote[]; // at most 20, oldest first
  readonly driftedTotal: number;
  readonly map: 'none' | 'behind' | 'current';
  readonly mapBehind: number; // mapped files that differ on disk
}
```

## File placement

- `packages/core/src/memory/drift.ts` — used by: `packages/core/src/project/record.ts` only. Kind: source. Role: a read-only question about memories. Copies: `packages/core/src/memory/decay.ts`, beside it; its test `drift.test.ts` sits beside it as `decay.test.ts` does.
- `apps/cli/src/commands/note_drift.ts` — used by: `apps/cli/src/commands/doctor.ts` only. Kind: source. Role: findings for the health check. Copies: `apps/cli/src/commands/readiness.ts`, which holds the `--away` findings for the same command; its test `apps/cli/src/cli_doctor_drift.test.ts` sits where `cli_doctor.test.ts` does.
- `site/docs.html`, `site/run-graph.js` — exist; generated from the viewer's guide, never edited by hand.

## Data flow

1. A person or an agent runs `lilcaddie doctor`. `examine` builds its findings as today.
2. After `recordFinding`, and only when the store file exists, `examine` opens the record, calls `noteDrift()` and closes the record in a `finally`. A failure to open is already reported by `recordFinding`; the drift check then adds nothing.
3. `noteDrift(conn, root)` reads every memory in force, oldest first (`id`, `key`, `scope`, `content`, `created_at`), in pages of 500.
4. For each, `namedIn` returns its named paths, bare file names and symbols. Paths are settled as they are found: outside the repository, with a wildcard or in a web address are dropped; the first part must exist at the root.
5. Each distinct path with a folder is asked of the disk once (`fs.existsSync`, after `isInside`). The missing ones are given to `ignoredPaths`, which runs `git check-ignore -z --` on them in calls of at most 200 paths; a missing path git would ignore is dropped.
6. The basenames of every mapped file are read once into a set; a bare file name not in it is gone. Every distinct symbol name is asked of `code_symbols` by exact name, 400 names to a query; a dotted name's first part is asked the same way, and its last part counts only when the first is defined.
7. When `indexed_files` is empty and no `index.refreshed` event exists, the map is `none`: step 6 is skipped and only paths with a folder are reported. Otherwise each mapped file is compared with the disk by size and time (one `stat` each, at most 20,000 files); any difference makes the map `behind`, with the count.
8. The report holds the first 20 drifted notes and the first 5 things of each, with totals.
9. `driftFindings` returns one finding. Nothing drifted: `ok`, "N note(s) checked against the code: none names a file or a symbol that is gone." Otherwise `note`: a first line with the counts, one line per note (`[key]` or the first 80 characters in quotes, the id, and what is gone: "`x`, which is not in the repository" or "`y`, which the code map does not define"), and one fix: how to correct and how to retire. A sentence is added for no map or a map behind. Every piece from a note goes through `oneLine`.
10. `printFindings` prints it; `--json` gives it as one object in `findings`. The exit code is unchanged.

## Decisions

- **D-1** Use OPT-1: regular expressions for the names, the disk and the map's own tables for the lookups, and git itself for ignored paths. Why: git already decides which files the map holds, so one source says what is ignored; no dependency. Reversible: yes, one module.
- **D-2** `check-ignore` is added to the questions the git helper may ask. Why: it is the only git question that answers for a path that does not exist, which is exactly the case here (a fresh clone has no `dist`); it reads and writes nothing, and it is run with the same safe options, no shell and paths after `--`. Reversible: yes. The security review reads this change.
- **D-3** The check is one more method of `ProjectRecord`, not of the engine. Why: doctor has no engine and must not create a store or record activity; `ProjectRecord` is the read-only face other commands use the same way. Reversible: yes.
- **D-4** One finding for the whole check, with one line per note in its text, not a finding per note. Why: a finding carries one fix, and twenty findings would print the same fix twenty times; `--json` keeps one object whose text has the lines. Reversible: yes; splitting later changes only the formatter.
- **D-5** A drifted note is the verdict `note`, never `problem`. Why: a name the map does not define may never have been a symbol, and doctor's exit code is read by scripts as "is the setup broken". Reversible: yes.
- **D-6** The map is called behind when a mapped file's size or time on disk differs from its row, or the file is gone. Why: the map records nothing else that could tell (AC-26), a `stat` per file is cheap next to starting git, and doctor may not refresh the map because that writes an event (AC-30). Capped at 20,000 files; past that the comparison is skipped and the report says `current`. Reversible: yes.
- **D-7** Three rules of the specification are applied more narrowly, as plan.md sets out: product names such as `Node.js` are not file names; a single name between backticks is a symbol only with a capital after a lower-case letter, an underscore or `()`; a dotted name's last part is looked up only when the map defines its first part. A token that is a file name is never also a symbol. Why: each rule as written reports ordinary words, which the idea rules out. Reversible: yes; each is one predicate. The audit lists them as deviations from spec.md.
- **D-8** Symbols are matched by exact name, with case. Why: `symbolsNamed` ignores case, which suits a search and would here hide a renamed `writememory`; and the exact match uses the index on `name`. Reversible: yes.

## Alternatives rejected

- OPT-2, the `ignore` package: rejected because it would be a second implementation of rules git already applies for the map, could disagree with it (nested ignore files, the user's global excludes), and adds a dependency to save one process start.
- OPT-3, `remark-validate-links`: rejected because it checks Markdown links, and notes name paths in plain sentences.
- Refreshing the map before checking: rejected because it writes to the ledger from a command that must change nothing.
- Listing the working tree with `git ls-files` and treating absence from it as "ignored": rejected because a missing file is absent whether or not it is ignored.
- Marking drifted notes where a session is shown them: left out by the specification; the report here is the first step.
