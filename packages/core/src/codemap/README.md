# codemap

An index of the source tree, kept in the store: which files exist, what each
defines, and what each refers to. Any harness can then ask "where is this?"
and "what depends on this?" without reading the tree again.

The idea comes from [graphify](https://github.com/Graphify-Labs/graphify):
parse code locally with tree-sitter, cache by content hash, and say plainly
which links are certain and which are guesses. lilcaddie keeps the result in its
own SQLite store, not in files, and leaves out graphify's clustering, its
model-written links and its viewer.

| Module              | Holds                                                            |
| ------------------- | ---------------------------------------------------------------- |
| `languages.ts`      | Per language: extensions, grammar file, and the query            |
| `extract.ts`        | Loading grammars; turning source into definitions and references |
| `codemap.ts`        | Refreshing the map, resolving imports, and reading the map       |
| `describe.ts`       | The text the MCP tools and the CLI print                         |
| `python_modules.ts` | The names of the modules that come with Python 3.13              |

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

A file that is not parsed (over one megabyte, in a language whose grammar is
missing from a broken installation, or stopped because it takes more than five
seconds to read) is still recorded. The answers of `map_search`, `map_file`,
`map_refs`, `map_affected` and `map_part`, and of the same commands of the CLI,
end with a note where one of these is in the index (`coverageNotes`). What a
hook says from the map has no such note. The hash of a file over a megabyte, or
of one that was stopped, is made of its size and time, not of its content.

## The tables

```
indexed_files   one row per source file: hash, size, time, language, parsed?
code_symbols    a definition: file, name, kind, container, lines
code_refs       a reference: file, relation, target as written, target_file
```

`from_symbol` of a reference is the definition it stands in. An address in a
page stands in none, so it holds the tag and attribute instead: `<script src>`,
`<a href>`, `<base href>`. `isLinkOfPage` tells by it a link or a picture from
a script. The scripts written in a page itself have no such place.

Some imports are not kept exactly as written. An address in `new URL` or a
reference comment that begins with a name (`job.ts`) is kept as `./job.ts`,
which is what it means. A wildcard of Kotlin keeps its `*`; one of Java does
not have it. An import in a module of Rust that is written inside its file is
kept as seen from the file: in `mod tests { … }`, `super::x` is kept as
`self::x`, `self::x` as `self::tests::x`, and `mod x;` as `tests/x`.

These are a cache of the working tree, not a projection of the ledger. The
ledger gets one `index.refreshed` event per refresh that changed something,
with the counts. Delete the three tables' rows and the next refresh rebuilds
them.

The event also says what was not read, which `filesNotRead` reads back, and
what the links rest on:

- `unread`: how many files there are of each kind that can import source and
  has no grammar here, by extension (`UNREAD_EXTENSIONS` in `languages.ts`:
  Vue, Svelte, Astro, MDX, Jupyter notebooks, Groovy, Scala).
- `overLimit`: how many source files were past the first 50,000, which are not
  indexed.
- `passedOver`: outside git only, how many source files stand in folders named
  like built output that people also keep source in (`bin`, `build`, `out`,
  `target`, `obj`, `coverage`), by language. They are not indexed. What stands
  in `dist` or in the folder of a tool is not counted. Absent where there are
  none.
- `manifests`: a digest of every `package.json` and of `pnpm-workspace.yaml`,
  which is what the imports were last followed by.
- `packageFolders`: the folder of each `package.json`, a member of the workspace
  or not, up to 2,000 of them. `packageFolders` reads them back.

Files under `.lilcaddie/` count in neither `unread` nor `passedOver`: they are
what lilcaddie works from, and no part of the application.

A refresh that finds only these changed records an event too, as does one after
a version of lilcaddie that did not record them. A file of more than 1 MB, one
that was stopped, or one whose brackets are nested more than 1,000 deep is indexed
with `parsed` false: its imports are not known. The parsers of JavaScript and
TypeScript fail for good on some texts nested over 2,000 deep, so such a text is
not handed to any. A page whose scripts had no grammar has a hash of its own, by
which the first refresh that has the grammar reads it again.

## A refresh

```
refreshCodeMap(context, {full})
  │ list files: git ls-files (tracked + untracked, not ignored),
  │             or a directory walk when there is no git,
  │             without folders named like built output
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
    re-resolve every import against the files now present,
      where a source file or a manifest changed
```

Reading and parsing happen before the transaction because parsing is
asynchronous and `store.write` is not. `full` reads and parses everything. A
file that was stopped is tried again only with `full`, or once its size, its
time or `EXTRACTOR_VERSION` changes.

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
| Python                 | it is relative, or exactly one file fits it, by the rules below    |
| Java, Kotlin           | exactly one file declares that name in that package                |
| Rust                   | it is a `mod`, or a `crate::`, `self::` or `super::` path          |
| Zig                    | it is an `@import` of a `.zig` path                                |
| HTML                   | it is a local `src` or `href`                                      |
| C#                     | never: a `using` names a namespace, which many files share         |
| Go                     | never: an import names a package, which many files share           |

- **What counts as an import in TypeScript or JavaScript**, beside `import`,
  `export … from`, `import()` and `require()`: a source file in a `new URL` whose
  base is `import.meta.url`; the calls of `jest` and `vi` that load a module
  (`mock`, `doMock`, `requireActual`, `importActual` and their like);
  `mock.module` of Node's test runner, also through the context of a test
  (`t.mock.module`); and a `/// <reference path>` above all code.
- **A relative path in TypeScript or JavaScript** is read without its `?query`
  or `#hash`. From TypeScript, `./o.js` leads to `o.ts` or `o.tsx` before
  `o.js`, as the compiler has it; from JavaScript, to `o.js`. Source comes
  before a declaration file (`.d.ts`, `.d.mts`, `.d.cts`), and a file before a
  folder. A folder leads to the `main` of its `package.json`, and to its
  `index` only where it names no `main`.
- **A path without an ending** leads to none where it could be a file or the
  folder beside it: where the file ends in `.mjs`, `.cjs`, `.mts` or `.cts`,
  which nothing adds, and the folder has an index; and, from JavaScript, where
  the file is TypeScript and the index is JavaScript.
- **Built output** (`dist/`, `build/`, `out/` at the top of a package) that is
  not in the index leads to the same path under `src/`.
- **The name of a package** is one here where exactly one member of the declared
  workspace has it. A folder that is no member, or any where no workspace is
  declared, is meant only where it alone has the name and no manifest at or
  above the importer lists it from a registry. A module of Node is never one.
- **A package's name alone** leads to what its `exports` gives for `.`, or else
  to its `main`. Its `index` is looked for only where it has neither: at its
  top, then in `src/` and `lib/`. Where `types`, `typings` or `module` then
  names another file here than that index, it leads to none.
- **A path inside a package** leads to what the package's `exports` gives for
  exactly that key. Where conditions lead to different files that are here, it
  leads to none; declaration files are passed over. Where `exports` does not
  settle it, there is no guess. A package without `exports` is looked in
  directly and under `src/`.
- **An absolute Python import** is looked for in the folder of the file and in
  every folder above it, up to the top of the repository, and in the `src/` of
  each. What fits only in a folder with an `__init__.py` or `__init__.pyi`, but
  for the top, settles nothing: Python looks for a bare name inside a package
  only where a file there is run as a script. So `import log` in
  `app/api/r.py` does not lead to `app/log.py` where `app` is a package.
- **A module that comes with Python** (`python_modules.ts`), imported by its bare
  name, never leads to a file here, whatever file has that name. Python has its
  own too, and which of the two it takes is not known here. It depends on the
  build of Python: `math` is built into the interpreter on Windows, and not in
  the Linux image of Python 3.13. It depends on the folder that Python looks in
  first: that of the script that is run or, with `python -m`, the one it is
  started in. So `import queue` in `main.py` does not lead to the `queue.py`
  beside it. A relative import (`from .logging import x`) is not held to this.
- **A module built into the interpreter or frozen into it** on every platform,
  such as `sys` and `time`, or `os`, `io` and `abc`, is always Python's own: it
  loads that before it looks in any folder. For any other that comes with
  Python, a file or folder of Python here with the first part of its name
  leaves the import in doubt on the architecture map.
- **`super::` and `self::` in Rust** are read from the module they stand in, one
  written inside a file as well: in `mod tests { … }` of `parser.rs`, `super` is
  `parser.rs`, and `mod x;` is `parser/tests/x.rs`.
- **A name in Java or Kotlin** is looked for by the package each file declares.
  Only a file of which no package is known is looked for by the end of its path.
- **A path in a page that begins with `/`** is looked for in the page's
  folder, in the nearest folder with a `package.json` (or else the top of the
  repository), and in the `public` folder of that. A page inside that `public`
  folder leads only to files in it.
- **`<base href>`** is what every other address in its page is read from. Where
  it is on another site, none leads to a file here.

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
- **A page in a package of another kind than Node** is looked up as if it were
  in the nearest Node package, or at the top of the repository.
- **`exports` with a pattern** (`./*`) is not followed.
- **Not read as imports**: `require.resolve`, `import.meta.resolve`,
  `import.meta.glob`, `require.context`, `new Worker`, `new SharedWorker` and
  `importScripts` with a path of their own, a type named in a JSDoc comment,
  Python's `importlib`, a name in Java or Kotlin written in full with no import,
  and what stands where a file has a syntax error.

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
   contract with the extractor: `parseCapture` in `extract.ts` has them all.
3. Add its grammar to `../../scripts/grammars.mjs`. Add the package to
   `ignoredBuiltDependencies` in `pnpm-workspace.yaml`: only its `.wasm` is
   used, never its native addon.
4. Add a case to `extract.test.ts`. A query that names a node type the grammar
   does not have fails when the grammar loads, so the test catches it.
5. If its imports can be resolved to files, add a case to `ImportResolver`.
6. Where its extension is in `UNREAD_EXTENSIONS`, take it out.
7. Bump `EXTRACTOR_VERSION` whenever a query changes, and whenever what an
   import leads to is worked out in another way, so that unchanged files are
   re-parsed and their imports resolved again.

## The Kotlin grammar

No official package ships a prebuilt Kotlin `.wasm`, so it is compiled from
[fwcd/tree-sitter-kotlin](https://github.com/fwcd/tree-sitter-kotlin) and
committed. `../../vendor/README.md` records what it was built from and how to
rebuild it.
