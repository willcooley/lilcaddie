# Notes that no longer match the code — investigation

## How it works today

**The health check.** `lilcaddie doctor` is `DOCTOR_COMMANDS.doctor` in `apps/cli/src/commands/doctor.ts`. `examine` builds a list of findings from separate functions (`nodeFinding`, `launcherFinding`, `definitionFindings`, `recordFinding`, `harnessFindings`, `sandboxDiskFindings`, and `awayFindings` with `--away`). A finding (`Finding` in `apps/cli/src/commands/readiness.ts`) is a verdict, one text and an optional `fix`. There are three verdicts: `ok` (✓), `problem` (✗) and `note` (·). `printFindings` prints the text, and the fix on a second line after `→` unless the verdict is `ok`. The command exits 1 only when some finding is a `problem`; with `--json` it prints the same findings as data. So "a warning" in the specification is a `note`, and "the exit code it has for warnings" is 0. The command is marked `needs: 'nothing'` and `unrecorded: true`: it is given no engine and writes no activity.

**How it reads the record.** `recordFinding` opens the store only when its file exists (`resolveStoreFile`), through `openRecord` in `packages/core/src/project/record.ts`, which returns a `ProjectRecord`: a fixed set of read-only questions over the store (`ledgerHead`, `usage`, `fleet`, …) and `close`. A test holds that doctor in a project where nothing has run does not create `.lilcaddie/state`. Opening an existing store applies any migration it lacks, as every command does.

**Notes.** Everything lilcaddie hands a session is a row of `memories` (`packages/core/src/memory/memory.ts`). An "approved note about the application" is a memory whose key begins `app-`; a lesson a person approved begins `learned-`; the rest are memories an agent wrote. A memory has a scope (`repo`, `loop:<name>` or `path:<glob>`), a kind, an optional key, text of at most 2,000 characters, and is in force while `superseded_by` and `retired_at` are both empty (`IS_ACTIVE`). `listMemories(conn, {limit})` returns those in force, newest first, at most 500 (`MAX_LISTED`).

**What "stale" means today.** When a memory with a `path:` scope is written, `coveredFiles` records the hash of each mapped file the glob covers (at most 200) in the row's `files`. `toMemories` compares those with the map's present hashes and puts each file whose hash differs, or that is no longer mapped, in `stale`; `staleNote` adds "(stale: … changed since this was written; check it still holds)" wherever the memory is shown, and `lilcaddie memory list --stale` lists them. Nothing reads a memory's text, a scope whose glob matched nothing when it was written records nothing, and a memory with scope `repo` or `loop:` is never stale.

**The code map.** `packages/core/src/codemap/codemap.ts` keeps `indexed_files` (path, hash, size, time, language) and `code_symbols` (file, name, kind, container, lines) for the files `listSourceTree` returns: what `git ls-files --cached --others --exclude-standard` lists (so ignore rules apply), or a walk without build folders where there is no git. Only files of a known language are mapped (`languageOf`, by extension: `.ts .mts .cts .tsx .js .mjs .cjs .jsx .java .kt .kts .cs .rs .zig .html .htm .py .pyi .go`). Symbol kinds are class, interface, enum, struct, trait, type, function, method, variable, namespace, module, element. `symbolsNamed(conn, names)` finds symbols by exact name without regard to case, for at most 400 names and 200 rows; `codeMapStats` gives counts and `refreshedAt`, the time of the last `index.refreshed` event, or null when the map was never built. The map is brought up to date by `refreshCodeMap`, called by the hooks after an edit, at a session's briefing and by `lilcaddie index`; doctor does not call it and has no engine to call it with. The map itself holds no "newest change": what can be compared is each mapped file's size and time on disk with the row.

**What to tell a person to do.** `lilcaddie memory retire <id> --reason <text>` retires a memory and is for a person only (`humanOnly`). A keyed memory is corrected by writing one with the same key (`lilcaddie memory add … --key`, or `memory_write`), which replaces it; notes with an `app-` key are replaced through the onboard loop.

**In this repository** (evidence #84): 33 memories are in force. Their text holds four paths that begin at the root (all exist), seven that do not begin at the root (`flows/shared/gates/lib/sarif.mjs`, `scripts/flows/lib.cjs`, `pbakaus/impeccable`, `@types/sarif` and so on), three bare file names (`engine.ts`, `lib.cjs`, `feature-specs.cjs`) and one single name between backticks (`replaces`, a field of a tool's input, not a symbol). Names of functions are written without backticks (`denyTool`, `writeMemory`).

## Relevant code

- `apps/cli/src/commands/doctor.ts` — `examine`, `recordFinding`: where a finding for drift would be added, after the record is known to open.
- `apps/cli/src/commands/readiness.ts` — `Finding`, `printFindings`: one text and one fix per finding; several lines must be several findings or one text with line breaks.
- `apps/cli/src/cli_doctor.test.ts` — how doctor is tested: a temporary project, `runIn(root, argv)`, matching on the printed lines.
- `packages/core/src/project/record.ts` — `ProjectRecord`, `openRecord`: where a read-only question over the store is offered to the command line.
- `packages/core/src/memory/memory.ts` — `listMemories`, `IS_ACTIVE`, `Memory`, `staleNote`, `coveredFiles`: the notes and the nearest existing feature.
- `packages/core/src/memory/decay.ts` and `decay.test.ts` — a small pure module beside `memory.ts` with its own test: the shape a new module would take.
- `packages/core/src/codemap/codemap.ts` — `symbolsNamed`, `codeMapStats`, `listSourceTree`, `mapPath`; `languages.ts` — `languageOf`, `LANGUAGE_SPECS`.
- `packages/core/src/orchestrator/worktree.ts` — `listWorktreeFiles`: the files git does not ignore.
- `packages/core/src/store/schema.ts` — `memories`, `indexedFiles`, `codeSymbols`.
- `packages/shared/src/text.ts` — `oneLine`: drops control characters; what printed text from a note goes through.
- `apps/cli/src/commands/record.ts` — `memory list`, `memory retire`, `memory add`: the commands a fix would name.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/*.ts`, `apps/cli/src/commands/README.md` — where the health check is described.

## Constraints

- Doctor has no engine and must not create a store: the check is made only when the store file exists, through `openRecord`, and is one more read-only method of `ProjectRecord`.
- The check writes nothing (AC-30): no event, no row. It must not call `refreshCodeMap`, which writes an `index.refreshed` event.
- A finding is one text. The list of drifted notes is either one finding whose text has several lines, or one finding per note; `--json` gives each finding as one object either way.
- Text from a memory is an agent's text: anything printed from it goes through `oneLine` (AC-28).
- `listMemories` stops at 500 and is newest first; the specification wants every note in force and the oldest first, so the check needs its own query.
- `symbolsNamed` takes at most 400 names and returns at most 200 rows, so it cannot answer "which of these 2,000 names are defined"; the check needs a query of its own over `code_symbols.name`, in chunks.
- Whether a path exists is asked of the disk for a path with a folder, and of `indexed_files` for a bare file name; a bare name can only be checked for the extensions the map reads.
- "A path the ignore rules leave out" needs git (`git check-ignore`, or absence from `listWorktreeFiles`); where there is no git repository nothing is ignored except the build folders the map's own walk skips.
- Parse, never cast (D1): rows come typed from Drizzle; nothing outside is read but file existence.
- Repository rules: named exports, `interface`, `readonly`, no `any`; errors are `LilCaddieError`; one source of truth (the list of extensions comes from `LANGUAGE_SPECS`, not a second list).
- How the files are arranged: (a) by the part of the product they serve — `packages/core/src/memory/`, `packages/core/src/codemap/`; (b) a test sits beside its code — `packages/core/src/memory/decay.test.ts`, `apps/cli/src/cli_doctor.test.ts`; (c) lower case with underscores, `.test.ts` for tests — `run_artifacts.ts`, `cli_doctor.test.ts`; (d) code used by more than one package lives in `packages/shared/src/` (`text.ts`), and within core in the folder that owns the thing; (e) apps import packages, `core` imports `shared`, never the reverse — `apps/cli/src/commands/doctor.ts` imports `@lilcaddie/core`; `packages/shared` imports nothing of the workspace.

## Unknowns

- **How often a name between backticks is not a symbol.** In this repository's 33 memories there is one such name and it is not a symbol (`replaces`), so here the symbol check would report one note wrongly and catch nothing, because function names are written without backticks. The specification chose backticks to avoid reporting ordinary words; whether that is the right trade can only be told from more repositories. The report's words ("the code map does not define it") are the guard.
- **What "the code map is older than the newest change it knows of" (AC-26) can mean.** The map records no such thing. What can be observed without writing: whether the map was ever built (`refreshedAt`), and whether a mapped file's size or time on disk differs from its row. The architecture must choose; comparing every mapped file costs one `stat` each.
- **The cost of `git check-ignore` for many paths** on Windows was not measured. One call can take many paths on standard input.
- **Speed (AC-31)** was not measured; nothing like it exists to measure. 1,000 notes of 2,000 characters is 2 MB of text for a few regular expressions, and the symbol lookup is an indexed query.
