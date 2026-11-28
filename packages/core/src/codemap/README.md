# codemap

An index of the source tree, kept in the store: which files exist, what each
defines, and what each refers to. Any harness can then ask "where is this?"
and "what depends on this?" without reading the tree again.

The idea comes from [graphify](https://github.com/Graphify-Labs/graphify):
parse code locally with tree-sitter, cache by content hash, and say plainly
which links are certain and which are guesses. looprig keeps the result in its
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

## Two strengths of link

| Link     | Made from                                  | Trust                                     |
| -------- | ------------------------------------------ | ----------------------------------------- |
| `import` | An import resolved to an indexed file      | Reliable                                  |
| `name`   | A call or supertype, matched by name alone | A guess: two `parse` functions look alike |

Imports are resolved without a compiler: relative paths for TypeScript,
JavaScript and HTML; package paths for Java and Kotlin; `mod`, `crate::`, `self::` and
`super::` for Rust; an `@import` of a `.zig` path for Zig. A C# `using` names a namespace, not a file, so it is never
resolved; C# and same-package Java dependents are found by name. When two
files could be the target, the import is left unresolved.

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
