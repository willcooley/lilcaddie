# codemap

An index of the source tree, kept in the store: which files exist, what each
defines, and what each refers to. Any harness can then ask "where is this?"
and "what depends on this?" without reading the tree again.

The idea comes from [graphify](https://github.com/Graphify-Labs/graphify):
parse code locally with tree-sitter, cache by content hash, and say plainly
which links are certain and which are guesses. lilcaddie keeps the result in its
own SQLite store, not in files, and leaves out graphify's clustering, its
model-written links and its viewer.

| Module         | Holds                                                            |
| -------------- | ---------------------------------------------------------------- |
| `languages.ts` | Per language: extensions, grammar file, and the query            |
| `extract.ts`   | Loading grammars; turning source into definitions and references |
| `codemap.ts`   | Refreshing the map, resolving imports, and reading the map       |
| `describe.ts`  | The text the MCP tools and the CLI print                         |

## Languages

| Language               | Grammar package                         | State  |
| ---------------------- | --------------------------------------- | ------ |
| TypeScript, TSX        | `tree-sitter-typescript`                | Parsed |
| JavaScript             | `tree-sitter-javascript`                | Parsed |
| Java                   | `tree-sitter-java`                      | Parsed |
| C#                     | `tree-sitter-c-sharp`                   | Parsed |
| Rust                   | `tree-sitter-rust`                      | Parsed |
| Zig                    | `@tree-sitter-grammars/tree-sitter-zig` | Parsed |
| HTML (and its scripts) | `tree-sitter-html`                      | Parsed |
| Python                 | `tree-sitter-python`                    | Parsed |
| Go                     | `tree-sitter-go`                        | Parsed |
| Kotlin                 | built by us, in `../../vendor`          | Parsed |

A file that is not parsed (over one megabyte, or in a language whose grammar
is missing from a broken installation) is still recorded, with its hash, and
every answer that could be missing something because of it says so.

## The tables

```
indexed_files   one row per source file: hash, size, time, language, parsed?
code_symbols    a definition: file, name, kind, container, lines
code_refs       a reference: file, relation, target as written, target_file
```

These are a cache of the working tree, not a projection of the ledger. The
ledger gets one `index.refreshed` event per refresh that changed something,
with the counts. Delete the three tables' rows and the next refresh rebuilds
them.

## A refresh

```
refreshCodeMap(context, {full})
  │ list files: git ls-files (tracked + untracked, not ignored),
  │             or a directory walk when there is no git
  │ keep those whose extension is a known language
  │ (.lilcaddie/ included: a project's gates are code; its state is not listed)
  ▼
  for each file ── size and mtime as recorded? ──► unchanged, not read
  │                        no
  ▼
  read, sha256 ── same hash? ──► record the new size and time only
  │                  no
  ▼
  parse with tree-sitter, run the language's query
  ▼
  one transaction:
    index.refreshed event
    delete rows of removed and changed files, insert the new rows
    re-resolve every import against the files now present
```

Reading and parsing happen before the transaction because parsing is
asynchronous and `store.write` is not. `full` reads and parses everything.

The same call then refreshes the application profile from the same listing
of the tree, in a transaction of its own; see `../profile/README.md`. A
profile that cannot be built does not fail the map refresh.

## Two strengths of link

| Link     | Made from                                  | Trust                                     |
| -------- | ------------------------------------------ | ----------------------------------------- |
| `import` | An import resolved to an indexed file      | Reliable                                  |
| `name`   | A call or supertype, matched by name alone | A guess: two `parse` functions look alike |

Imports are resolved without a compiler, per language:

| Language               | An import resolves to a file when                                  |
| ---------------------- | ------------------------------------------------------------------ |
| TypeScript, JavaScript | it is a relative path, or names a package this repository contains |
| Java, Kotlin           | exactly one file declares that name in that package                |
| Rust                   | it is a `mod`, or a `crate::`, `self::` or `super::` path          |
| Zig                    | it is an `@import` of a `.zig` path                                |
| HTML                   | it is a local `src` or `href`                                      |
| C#                     | never: a `using` names a namespace, which many files share         |

When two files could be the target, the import is left unresolved and the
dependency is found by name instead. A name that only stands for an import
(`const fs = require('fs')`, `const std = @import("std")`) is not listed as a
definition.

## What is known not to work

Found by indexing real projects (see "Tried on" below), and not fixed:

- **TypeScript path aliases** (`@/components/x` from `tsconfig.json` `paths`)
  are not resolved. Workspace package names are.
- **Rust imports from another crate of the same workspace**
  (`use grep_searcher::Searcher`) are not resolved; `Cargo.toml` is not read.
- **Kotlin multiplatform**: an `expect` and its `actual`s declare the same
  name, so imports of it stay unresolved, by design.
- **C#** has no import links at all, only name links.
- **Calls are by name.** `a.close()` and `b.close()` are the same reference.
- A change to a `package.json` alone does not re-resolve imports; the next
  refresh that sees a changed source file does.

## Tried on

Unit tests use small fixtures. On 2026-11-28 the map was also built for real
trees, read-only, to see what the fixtures do not show:

| Project                 | Language   | Files | First index | Repeat | Imports resolved |
| ----------------------- | ---------- | ----- | ----------- | ------ | ---------------- |
| this repository         | TypeScript | 122   | 0.8 s       | 0.2 s  | not measured     |
| a private monorepo      | TypeScript | 665   | 2.2 s       | 0.14 s | 1833 of 2694     |
| Kotlin/kotlinx-datetime | Kotlin     | 254   | 1.1 s       | 0.08 s | 131 of 972       |
| google/gson             | Java       | 270   | 1.2 s       | 0.08 s | 1129 of 2803     |
| JamesNK/Newtonsoft.Json | C#         | 951   | 11 s        | 0.15 s | 0 of 5695        |
| BurntSushi/ripgrep      | Rust       | 105   | 1.8 s       | 0.05 s | 109 of 490       |
| zigtools/zls            | Zig        | 90    | 0.8 s       | 0.05 s | 238 of 403       |

Most unresolved imports are of the standard library or of dependencies, which
are not in the tree. The times are from one Windows machine; the C# and Rust
ones were measured before the grammars were warm in the file cache.

## Adding a language

1. Add it to `CODE_LANGUAGES` in `../store/schema.ts` and run `db:generate`
   (the column is text, so no migration results; the snapshot changes).
2. Give it an entry in `LANGUAGE_SPECS` with a query. Capture names are the
   contract with the extractor, documented at the top of `languages.ts`.
3. Add its grammar to `../../scripts/grammars.mjs`. Add the package to
   `ignoredBuiltDependencies` in `pnpm-workspace.yaml`: only its `.wasm` is
   used, never its native addon.
4. Add a case to `extract.test.ts`. A query that names a node type the grammar
   does not have fails when the grammar loads, so the test catches it.
5. If its imports can be resolved to files, add a case to `ImportResolver`.
6. Bump `EXTRACTOR_VERSION` whenever a query changes, so files are re-parsed.

## The Kotlin grammar

No official package ships a prebuilt Kotlin `.wasm`, so it is compiled from
[fwcd/tree-sitter-kotlin](https://github.com/fwcd/tree-sitter-kotlin) and
committed. `../../vendor/README.md` records what it was built from and how to
rebuild it.
