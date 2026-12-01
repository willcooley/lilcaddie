# vendor

Files lilcaddie needs that no package it trusts ships ready to use. Each was
built here, once, from a named source, and is committed.

| File                      | Built from                                                                        | Licence                              |
| ------------------------- | --------------------------------------------------------------------------------- | ------------------------------------ |
| `tree-sitter-kotlin.wasm` | [fwcd/tree-sitter-kotlin](https://github.com/fwcd/tree-sitter-kotlin) tag `0.3.8` | MIT, in `tree-sitter-kotlin.LICENSE` |

## `tree-sitter-kotlin.wasm`

The Kotlin grammar for the code map (`../src/codemap`). The npm package
`tree-sitter-kotlin` ships the grammar's source but no WebAssembly build, so it
is compiled here.

- Source commit: `e1a2d5ad1f61f5740677183cd4125bb071cd2f30` (tag `0.3.8`)
- Built with: tree-sitter CLI `0.27.2`, on 2026-11-28
- sha256: `8b1bf3ae5ebb462697ffc54c9c80465aa3f9636e3404778f3c373dd5266994f8`

To rebuild it, for a newer grammar or a newer parser runtime:

```sh
git clone --branch <tag> https://github.com/fwcd/tree-sitter-kotlin
cd tree-sitter-kotlin
tree-sitter build --wasm      # downloads its own WebAssembly toolchain
cp tree-sitter-kotlin.wasm <lilcaddie>/packages/core/vendor/
```

Then update the commit, the CLI version and the hash above, bump
`EXTRACTOR_VERSION` in `../src/codemap/extract.ts`, and run the tests: the
Kotlin query in `../src/codemap/languages.ts` names node types of this grammar
and fails to load if a new version renamed one.

`scripts/grammars.mjs` copies the file into `grammars/` with the others when
the package is built.
