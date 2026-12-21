# @lilcaddie/shared

Primitives every other lilcaddie package builds on. No runtime dependencies, and
it imports nothing else from this repository.

| Module           | Holds                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `errors.ts`      | `LilCaddieError` (code + hint), `errorChain`, `assertNever`                                   |
| `hash.ts`        | `sha256`, `canonicalJson` (stable bytes for hashing)                                          |
|                  | `describeValue`: a value as text for a message; never hashed                                  |
| `ids.ts`         | Branded ids: `newId`, `parseId`                                                               |
| `env.ts`         | The one registry of environment variables, and the clock                                      |
|                  | The sandbox's marker file, the folder and file of its agreement, and its folder of bundles    |
| `glob.ts`        | Globbing, file hashing, `isInside` (path-escape check)                                        |
| `path_key.ts`    | `pathKey`: the key of a folder by its real path, lower-cased on Windows                       |
| `text.ts`        | `truncate`, `tailLines`, `firstLine`, `stripBom`, `withoutTrailing`                           |
| `numbers.ts`     | `requireWhole`, `pageLimit`: checked page sizes and positions                                 |
| `address.ts`     | `isServerAddress`: any `https://` address, and `http://` to this machine only                 |
| `redact.ts`      | `redactSecrets`, `redactValue`: secrets taken out of what is recorded                         |
| `write.ts`       | `writeFileWhole`, `removeTree`: a file replaced whole, a folder removed                       |
| `program.ts`     | `resolveProgram`: where a program is on the `PATH`                                            |
| `user_dir.ts`    | `userDirectory`: the person's own `.lilcaddie` folder                                         |
| `notices.ts`     | The licence notices of the packages a build bundles                                           |
| `harness_ids.ts` | The supported harnesses, the hook events lilcaddie understands, `PROJECT_DIR`, `NAME_PATTERN` |
| `theme.ts`       | The theme the command line and the viewer share: colours, what each means, as CSS and as ANSI |
| `index.ts`       | The package's exports (the theme has its own entry, `@lilcaddie/shared/theme`)                |

`canonicalJson` is what every ledger hash is made from, so its output is
pinned by golden vectors in `vectors/canonical_json.json`: each input, the
exact bytes it must give, and their SHA-256. A vector that stops passing
means ledgers already written no longer verify. It refuses what JSON would
silently turn into something else: `NaN` and `Infinity` (written as `null`),
a `Map` or a `Set` (written as `{}`).

**Add something here when** two packages need it and it has no opinion about
loops, stores or harnesses. **Do not** add a dependency: this package staying
dependency-free is what lets everything else import it.

`env.ts` and `ids.ts` are the only modules in the repository allowed to read
the clock, randomness or `process.env`; the lint config enforces that.
