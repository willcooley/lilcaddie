# @looprig/shared

Primitives every other looprig package builds on. No runtime dependencies, and
it imports nothing else from this repository.

| Module           | Holds                                                           |
| ---------------- | --------------------------------------------------------------- |
| `errors.ts`      | `LooprigError` (code + hint), `errorChain`, `assertNever`       |
| `hash.ts`        | `sha256`, `canonicalJson` (stable bytes for hashing)            |
| `ids.ts`         | Branded ids: `newId`, `parseId`                                 |
| `env.ts`         | The one registry of environment variables, and the clock        |
| `glob.ts`        | Globbing, file hashing, `isInside` (path-escape check)          |
| `text.ts`        | `truncate`, `tailLines`, `firstLine`, `stripBom`                |
| `numbers.ts`     | `requireWhole`, `pageLimit`: checked page sizes and positions   |
| `harness_ids.ts` | The supported harnesses and the hook events looprig understands |

**Add something here when** two packages need it and it has no opinion about
loops, stores or harnesses. **Do not** add a dependency: this package staying
dependency-free is what lets everything else import it.

`env.ts` and `ids.ts` are the only modules in the repository allowed to read
the clock, randomness or `process.env`; the lint config enforces that.
