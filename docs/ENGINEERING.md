# Engineering rules for lilcaddie

**Audience: any agent or person changing this repository.** These rules are
binding. They are written to be followed literally.

Three sources, in this order of precedence:

1. **This document.** Where it is stricter than Google's guide, it wins.
2. **The [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)**,
   as packaged by [gts](https://github.com/google/gts) (our Prettier settings
   are gts's).
3. **_Software Engineering at Google_** for testing and review practice.

## How to read a rule

Every rule has an id (`D1`, `G4`, …), and every rule says how it is enforced:

| Label      | Meaning                                                                |
| ---------- | ---------------------------------------------------------------------- |
| **lint**   | Oxlint fails the build. The message carries the rule id.               |
| **tsc**    | The TypeScript compiler fails the build.                               |
| **test**   | A test in this repo fails if the rule is broken.                       |
| **review** | **Nothing automatic catches it.** You must check it yourself (see §6). |

Rules marked **review** are the ones most likely to be broken, precisely
because no tool objects. Treat them as the most important, not the least.

When a rule can be made executable, make it executable. A sentence in this file
is followed most of the time; a lint rule is followed every time. If you find
yourself adding a **review** rule, first ask whether it can be a lint rule, a
type, or a test instead.

---

## §0 Non-negotiables

### N1 — Never switch off a check

Do not disable, relax, skip or delete a check to get to green.

- `// oxlint-disable…` and `// eslint-disable…` comments **fail lint** here:
  `lilcaddie-no-inline-config`, which every `lint` script runs beside Oxlint,
  refuses any source file that holds one.
- No `@ts-ignore`, no `@ts-nocheck`. `@ts-expect-error` is allowed only in a
  test, with a description of the error being asserted.
- Do not change `packages/typescript-config` or `packages/oxlint-config` to
  make an error go away. Do not delete, skip (`it.skip`), or weaken a failing
  test.

If you believe a rule is wrong for a specific file, the only route is a new
entry in the `exceptions` list of that package's own `oxlint.config.ts`
(`packages/shared/oxlint.config.ts` shows the form), naming the rule and the
reason, and you say so in your report. That is a change to the rules of the
project: **ask the user first.**

_Enforced by: **lint** (`lilcaddie-no-inline-config`, `ban-ts-comment`); **review** for the rest._

### N2 — `pnpm verify` before you say "done"

```sh
pnpm verify   # build + typecheck + lint + test (via Turborepo), then format check
```

It must exit 0. Run it after your last edit, not before it. If you only ran
part of it, say which part.

_Enforced by: **review**._

### N3 — Report what happened, not what you hoped

- A failing check is reported as failing, with its output.
- Something you did not run is reported as not run. "Typechecks" is not "works".
- Something that passed is stated plainly, without hedging.
- If you found and fixed a bug in code you had already called finished, say so.

_Enforced by: **review**._

### N4 — Never hand-edit generated files

| Generated                                          | Change it by                                                                                                                                                                                              |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/drizzle/NNNN_*.sql` from the schema | editing `schema.ts`, then `pnpm --filter @lilcaddie/core db:generate`                                                                                                                                     |
| `packages/core/drizzle/meta/*`                     | the same command                                                                                                                                                                                          |
| `pnpm-lock.yaml`                                   | `pnpm install`                                                                                                                                                                                            |
| `dist/`                                            | `pnpm build`                                                                                                                                                                                              |
| `docs/standards/library.md`                        | editing `packages/standards/src/library/*.json`, then `pnpm --filter @lilcaddie/core build` and `pnpm --filter @lilcaddie/core standards:page`                                                            |
| `packages/viewer/src/docs/library.json`            | editing `packages/standards/src/library/*.json`, then `pnpm --filter @lilcaddie/viewer... build`, `pnpm --filter @lilcaddie/viewer docs:library` and `pnpm format`; then `docs:site` for `site/docs.html` |

A **custom** migration (SQL Drizzle cannot express: triggers, FTS5) is the one
hand-written exception. Create it with
`drizzle-kit generate --custom --name=<name>`, never by adding a file yourself,
so it is registered in the journal. Separate its statements with
`--> statement-breakpoint` — not `;` — because a trigger body contains
semicolons. A migration that has shipped is never edited; add a new one.

_Enforced by: **test** (`store.test.ts` asserts every table, trigger and the FTS index exist after migrating); **review**._

### N5 — Ask before adding a dependency

Prefer Node built-ins, then what is already installed. A new dependency is a
decision for the user: name it, say what it replaces, and wait. Never add a
package to `onlyBuiltDependencies` (which lets it run install scripts) without
asking; see the comment in `pnpm-workspace.yaml` for what went wrong the one
time that was done casually.

_Enforced by: **review**._

---

## §1 Google TypeScript style

Formatting — indentation, quotes, wrapping, trailing commas — belongs to
Prettier. Never format by hand and never argue with it: run `pnpm format`.

### G1 — Named exports, ES modules

No default exports. No `namespace`. One module per file.

```ts
export function openStore(file: string): Store {…}   // do
export default function openStore(…) {…}              // don't
```

Tool config files (`*.config.ts`) are the only exception,
because the tools require a default export.

_Enforced by: **lint** (`[G1]`)._

### G2 — Naming

| Thing                                        | Style              | Example                           |
| -------------------------------------------- | ------------------ | --------------------------------- |
| Types, interfaces, classes, type parameters  | `UpperCamelCase`   | `LedgerEvent`, `RunId`            |
| Functions, variables, parameters, properties | `lowerCamelCase`   | `appendEvent`, `prevHash`         |
| Module-level constants                       | `CONSTANT_CASE`    | `GENESIS_HASH`, `EVENT_KINDS`     |
| File names                                   | `lower_snake_case` | `harness_ids.ts`, `store.test.ts` |

- Treat abbreviations as words: `nowIso`, `parseId`, `Db` — not `nowISO`, `DB`.
- No leading or trailing underscores. The single exception is a parameter you
  are required to declare but do not use (`_event`).
- Names describe meaning, not type: `markerPath`, not `str`.

_Enforced by: **lint** (`naming-convention`) for identifiers; **review** for file names and abbreviations._

### G3 — `interface` for shapes, `readonly` by default

- Object shapes are `interface`. `type` is for unions, tuples and aliases.
- Every property and array you do not reassign is `readonly`. Start readonly
  and remove it only when you write the mutation.

```ts
export interface LedgerEvent {
  readonly seq: number;
  readonly payload: EventPayload;
}
export function matchFiles(root: string, patterns: readonly string[]): string[];
```

_Enforced by: **lint** (`consistent-type-definitions`, `prefer-readonly` for private members); **review** for `readonly` on interface properties and parameters._

### G4 — Closed sets are an `as const` tuple plus a derived union

Never write the list of allowed values twice. Declare the tuple once; derive
the type and the runtime check from it. No `const enum`.

```ts
export const RUN_STATUSES = ['active', 'paused', 'escalated', …] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
// The same tuple feeds the database column and any validator:
status: text('status', {enum: RUN_STATUSES}).notNull(),
```

_Enforced by: **lint** (`[G4]` bans `const enum`); **review** for the pattern._

### G5 — Visibility

Use `private` / `protected`. Do not use `#private` fields. Do not write
`public` — it is the default.

_Enforced by: **lint** (`[G5]`, `explicit-member-accessibility`)._

### G6 — Control flow

- `for (const x of xs)`. Never `for…in`.
- `===` and `!==`. The one permitted loose comparison is `x == null` to test
  for both `null` and `undefined`.
- `const` unless you reassign; never `var`.
- Braces on every multi-line block. A single-line guard may omit them:
  `if (!row) return null;`

_Enforced by: **lint** (`[G6]`, `eqeqeq`, `no-var`, `prefer-const`)._

### G7 — Types

- Never `any`. Use `unknown` and narrow it.
- Never the non-null assertion `!` in source. Handle the `undefined`.
- `T[]` for simple element types, `Array<T>` for complex ones.
- `import type {…}` / inline `type` for type-only imports.
- Type assertions (`as`) are permitted in exactly three cases. Anything else
  is a bug waiting to happen:

  | Allowed `as`                                                 | Example                                                  |
  | ------------------------------------------------------------ | -------------------------------------------------------- |
  | Widening, which cannot be wrong                              | `HARNESS_IDS as readonly string[]`, `x as unknown`       |
  | Branding a value **after** validating it                     | `return raw as RunId` at the end of `parseId`            |
  | Narrowing on the line after the runtime check that proves it | `typeof v === 'object'` → `v as Record<string, unknown>` |

_Enforced by: **lint** (`no-explicit-any`, `no-non-null-assertion`, `array-type`, `consistent-type-imports`, `[D1]` for `JSON.parse` casts); **review** for other `as`._

### G8 — Errors are `Error`s

Throw only `Error` subclasses, always with `new`. A caught value is `unknown`;
never assume it is an `Error`. See **D6** for what to throw.

_Enforced by: **lint** (`only-throw-error`); **tsc** (`useUnknownInCatchVariables`)._

### G9 — Comments and documentation

- No comment by default. Names, types and tests say what the code does.
- A comment is written only where the code would confuse or mislead the next
  reader without it: one plain line stating the fact. Never a story, never a
  history, never a restatement of a name or a signature.
- Comments a tool reads stay: a block lint would call empty says why it is
  empty (D6), a scanner's directive (`nosemgrep`), a licence attribution.
- No commented-out code. No `TODO` without an owner or issue.

_Enforced by: **review**._

---

## §2 Outside data and failure

The stance: **every value from outside the process is hostile until parsed,
every resource is leaked until proven closed, and every failure will happen.**

### D1 — Parse at the boundary; never cast external data

Anything that enters the process is `unknown` until a parser has checked it:
CLI arguments, environment variables, MCP tool arguments, hook stdin, config
files, loop definitions, file contents, **and JSON read back from our own
database**. A TypeScript type is a claim, not a check.

Parse once, at the edge, into a typed value. Inside the boundary, trust the type.

```ts
// don't — asserts a shape nobody verified. `null` in the file → TypeError.
const marker = JSON.parse(raw) as SandboxMarker;

// do — schema is the source of truth; the type is derived from it (R1).
const sandboxMarkerSchema = z.object({
  pid: z.number().int().positive(),
  startedAt: z.string().min(1),
});
export type SandboxMarker = z.infer<typeof sandboxMarkerSchema>;

const result = sandboxMarkerSchema.safeParse(JSON.parse(raw) as unknown);
```

This rule exists because the "don't" above was real code in this repo, passed
typecheck, lint and its tests, and crashed on a malformed file. A union type on
a parameter is equally not a check: `openStore(file, journal?: JournalMode)`
silently accepted any string from a JavaScript caller until `parseJournal`
validated it.

_Enforced by: **lint** (`[D1]` for `JSON.parse(...) as T`); **test** (malformed-marker cases); **review** for every other boundary._

### D2 — Validate before you acquire; release on every path

Order every function that takes a resource (file handle, database, child
process, lock, lease) like this:

1. Validate **all** inputs. Throwing here leaks nothing.
2. Acquire the resource.
3. Put **everything** between acquisition and hand-off inside one `try`.
4. In `catch`, release, then rethrow with the cause attached.

```ts
export function openStore(file: string, journal?: string): Store {
  const mode = parseJournal(journal ?? readEnv(ENV.journal)); // 1. before the handle exists
  const sqlite = new Database(file, {timeout: 5_000});        // 2.
  try {                                                       // 3. one guard, no gaps
    sqlite.pragma(`journal_mode = ${JOURNAL_PRAGMA[mode]}`);
    migrate(drizzle(sqlite, {schema}), {migrationsFolder: MIGRATIONS_DIR});
  } catch (error) {
    sqlite.close();                                           // 4.
    throw new LilCaddieError(`Could not open the state store…`, {cause: error});
  }
```

The first version of this function validated after opening, and a bad
`LILCADDIE_JOURNAL` left the handle open — on Windows that locks the file and its
directory. **Write a test for the failure path** (T3): it is the only way this
is caught.

_Enforced by: **test** (`releases the file handle when setup fails after the open`); **review**._

### D3 — Make illegal states unrepresentable

- A closed set of values is a union (G4), never `string`.
- A result that can fail in an expected way is a discriminated union, so the
  caller cannot read the success fields without checking:

  ```ts
  export type ChainVerdict =
    | {readonly ok: true; readonly count: number; readonly head: string}
    | {
        readonly ok: false;
        readonly count: number;
        readonly brokenAt: number;
        readonly problem: string;
      };
  ```

- Ids are branded (`RunId`, `DecisionId`, `MemoryId`). A plain `string` cannot
  be passed where a `RunId` is required; the only ways to get one are `newId`
  and `parseId`.
- Optional means optional. Do not use `''`, `0` or `-1` as "absent"; use
  `null` or `undefined` and let the compiler make callers handle it.

_Enforced by: **tsc**; **review** for choosing the right shape._

### D4 — Every switch over a union is exhaustive

End it with `assertNever`. When a member is added to the union, the compiler
then points at every switch that needs a new case.

```ts
switch (decision.action) {
  case 'advance': …; break;
  case 'retry': …; break;
  default: assertNever(decision.action, 'decision action');
}
```

_Enforced by: **lint** (`switch-exhaustiveness-check`); **tsc** (`noFallthroughCasesInSwitch`, `noImplicitReturns`)._

### D5 — No truthiness

Write the comparison you mean. `0`, `''` and `NaN` are falsy and are usually
valid values.

```ts
if (items.length > 0)          // do
if (pid !== undefined)         // do
if (items.length) / if (pid)   // don't
```

`invariant(condition, message)` takes a `boolean` for the same reason — you
must write `invariant(x !== undefined, …)`, not `invariant(x, …)`.

Nullable strings and nullable booleans may be tested directly
(`if (query.text)`), because "empty or absent" is the intended meaning there.

_Enforced by: **lint** (`strict-boolean-expressions`)._

### D6 — Errors are prompts

An agent reads the error and acts on it. So every error we throw says what is
wrong **and what to do next**.

```ts
throw new LilCaddieError(`"${raw}" is not a journal mode.`, {
  code: 'E_INVALID_INPUT',
  hint: `Use "delete" (default) or "wal" — as the openStore argument or in ${ENV.journal}.`,
});
```

- Throw `LilCaddieError` with a `code` from the `ErrorCode` union. Callers branch
  on `code` (`isLilCaddieError(e, 'E_LEASED')`), **never** on message text.
- When you catch and rethrow, pass `cause`. Never discard the original.
- Where an error is shown to a human or an agent, use `errorChain(error)`, not
  `error.message`. Libraries wrap driver errors: Drizzle's message is
  `Failed to run the query '…'` and the real SQLite reason is in `cause`.
- Never swallow an error silently. A `catch` that deliberately ignores must
  contain a comment saying why that is safe:

  ```ts
  } catch {
    // No readable marker: no sandbox owns this store.
    return;
  }
  ```

- Read a system error code with `errorCode(error)`, never
  `(error as NodeJS.ErrnoException).code`.

_Enforced by: **lint** (`only-throw-error`); **test** (`errorChain surfaces the root cause`); **review** for hints and for catch comments._

### D7 — An index may not exist

`noUncheckedIndexedAccess` makes `xs[0]` and `record[key]` possibly
`undefined`. Handle it with `?.`, `??`, `.at()`, or an explicit check. Do not
reach for `!`.

_Enforced by: **tsc**; **lint** (`no-non-null-assertion`)._

### D8 — Every state change is one transaction: event plus projection

The ledger (`events`) is the system of record. Every other table is a
projection of it. They must never disagree, so:

- Every mutation happens inside `store.write(tx => …)`.
- Inside it, append the event **and** update the projection. Never one without
  the other.
- `appendEvent` takes a `Tx`, not a `Db`, so it cannot be called outside a
  transaction. Do not weaken that signature.
- Callbacks passed to `store.write` are synchronous. Do not `await` inside one,
  and do not call `store.write` from inside another; pass `tx` down.
- Never `UPDATE` or `DELETE` on `events`. The database refuses (triggers), and
  the hash chain exposes any bypass.

_Enforced by: **tsc** (the `Tx` parameter type — a type-level assertion in `store.test.ts` fails the typecheck if a `Db` ever becomes assignable to it); **test** (rollback, append-only, tamper detection); **review** for "event and projection together"._

### D9 — Determinism: one clock, one id source, canonical bytes

The same inputs must produce the same bytes, or hash chains and reproducible
artifacts mean nothing.

- Time comes only from `nowIso()`. Never `Date.now()` or `new Date()`.
- Ids come only from `newId()`. Never `Math.random()`.
- Anything that is hashed or compared is serialized with `canonicalJson()`,
  never `JSON.stringify()`.
- Text written to disk goes through `lf()`.

_Enforced by: **lint** (`[D9]`); **test** (`canonicalJson` cases); **review** for `JSON.stringify` on hashed values._

### D10 — Bound everything

Nothing an agent or a subprocess produces is trusted to be small or to finish.

- Output: `truncate()` / `tailLines()` before storing or returning it.
- Time: every subprocess and network call has a timeout.
- Repetition: every retry and every loop has a budget, held in data.
- Queries: every list has a `limit`, clamped on both ends
  (`Math.min(Math.max(1, limit), 500)`).

_Enforced by: **review**._

### D11 — Paths and SQL

- A path that came from outside is checked with `isInside(root, path)` before
  any read or write. `path.join` does not stop `..`.
- SQL is written with the Drizzle query builder or the `sql` tagged template,
  which binds parameters. **Never build SQL by concatenating or interpolating a
  value.**
- Where SQL genuinely cannot take a parameter (`PRAGMA`), interpolate only a
  value looked up from a constant table, after validation:

  ```ts
  const JOURNAL_PRAGMA: Readonly<Record<JournalMode, string>> = {
    delete: 'DELETE',
    wal: 'WAL',
  };
  sqlite.pragma(`journal_mode = ${JOURNAL_PRAGMA[mode]}`);
  ```

_Enforced by: **test** (`isInside` cases); **review**._

### D12 — Decide which way each component fails, and write it down

"Handle the error" is not a design. For each component, state whether a
failure blocks or allows, and test it:

| Component                  | Fails           | Because                                            |
| -------------------------- | --------------- | -------------------------------------------------- |
| A gate that crashes        | closed          | An unevaluated gate must never count as passed.    |
| A lifecycle hook           | open            | A broken hook must not trap or brick the agent.    |
| A write no guard checked   | closed          | A single link must not switch off the guard.       |
| A discard no guard checked | closed          | It may take the work of another session or agent.  |
| Opening the store          | closed          | Never run against a store in an unknown state.     |
| A malformed sandbox marker | open (as stale) | A crashed sandbox must not lock the store forever. |

Gates are built and tested to this (`packages/core/src/loop/gates.ts`). So are the hooks (`packages/harness/src/hooks.ts`), which fail open but for what is named here.
Where a link keeps the project from loading, or the project loads and the guard
then fails, the pre-tool hook refuses a write it could not check and a git command
that throws changes away, unless `guard.mode` is `monitor`. In either mode it then
still refuses a write to `.lilcaddie/config.json` or `.lilcaddie/sandbox.json` and a
command that changes who is acting. A project that cannot be loaded for another
reason, such as broken JSON, still leaves the agent free.

With the record in the sandbox, the hook answers on the host where a link keeps
the project from loading. In every other case a hook runs in the sandbox or not at all: where
a person has not agreed to the definitions as they are now, or the sandbox does not
start, nothing is guarded, and stderr says why. A broken `.lilcaddie/sandbox.json`
stops every hook, the one on the host too, also in a project that never used the
sandbox.

_Enforced by: **review**._

---

## §3 One source of truth

This is about **knowledge**, not text: every fact has exactly one authoritative
place, and everything else is derived from it.

### R1 — One source of truth per fact; derive the rest

| Fact                       | The one place                         | Derived from it                                |
| -------------------------- | ------------------------------------- | ---------------------------------------------- |
| Table and column shapes    | `packages/core/src/store/schema.ts`   | Row types (`$inferSelect`), migrations         |
| Allowed values of a set    | its `as const` tuple                  | the union type, the column `enum`, validators  |
| Shape of external data     | its zod schema                        | the type (`z.infer`)                           |
| Environment variable names | `ENV` in `packages/shared/src/env.ts` | every read (`readEnv`, `envFlag`)              |
| Event kinds                | `EVENT_KINDS` in `ledger.ts`          | `EventKind`                                    |
| Error codes                | `ERROR_CODES` in `errors.ts`          | `ErrorCode`, every `code:`, `isLilCaddieError` |
| Harness names              | `HARNESS_IDS` in `harness_ids.ts`     | `HarnessId`, `isHarnessId`                     |

Concretely, never:

- write an `interface` that restates a table — use `typeof table.$inferSelect`;
- write a type next to a zod schema — use `z.infer`;
- write an env var name as a string literal — add it to `ENV`;
- write a list of allowed values in a second place.

_Enforced by: **lint** (`[R1]` for `process.env`); **review** for the rest._

### R2 — Look before you write; respect the dependency direction

```
packages/shared, packages/standards   (no runtime dependencies; standards is data)
      ↑
packages/core      (the engine); packages/ui   (the pages' components, on shared alone)
      ↑
packages/harness, packages/viewer   (hook adapters; the live viewer)
      ↑
apps/cli, apps/mcp (things that run)
```

- Imports point up this list only. Neither `shared` nor
  `standards` imports anything from the repo.
- `packages/` holds libraries; `apps/` holds things that run. An app may import
  a package. A package never imports an app.
- `packages/typescript-config` and `packages/oxlint-config` are configuration,
  not code: every package extends them and declares them in `devDependencies`.
- A package declares every tool its `scripts` run. Versions shared across
  packages are stated once, in the `catalog` in `pnpm-workspace.yaml`, and
  referenced as `"catalog:"`.
- A new package starts from a two-line `tsconfig.json`, a two-line
  `tsconfig.build.json` and an `oxlint.config.ts` that calls
  `defineLilCaddieConfig`. Copy those from `packages/core`; do not restate
  compiler options or rules.
- Before writing a helper, search for it:
  `rg "export function" packages/shared/src`. Hashing, globbing, truncation,
  ids, error helpers and env access already exist. Use them.
- A helper needed by two packages moves down into the lowest package that both
  can import. Never copy it.

_Enforced by: **tsc** (a package can only import what its `package.json` declares); **review**._

### R3 — Extract at the third copy, not before

- First occurrence: write it.
- Second: duplicate it, knowingly.
- Third: now the shape is clear — extract it.

Two blocks that look alike but would change for **different reasons** are not
duplication, and merging them is a mistake that costs more than the repetition.
A wrong abstraction is harder to remove than three copies.

_Enforced by: **review**._

### R4 — Name your constants

No number or string with meaning appears twice, or appears once without a name.
`{timeout: 5_000}` next to a named option is fine; a bare `500` in a `Math.min`
needs a constant whose name says what it bounds.

_Enforced by: **review**._

### R5 — A test repeats its setup so it reads alone

In tests, clarity beats reuse (_Software Engineering at Google_). Repeat setup inside a test when that lets a reader
understand it without scrolling. Share only mechanical helpers (`thrownBy`,
`append`). Never share assertions or hide the value under test in a helper.

_Enforced by: **review**._

---

## §4 Testing

### T1 — Test behaviour, through the public API

One behaviour per test. The name is a sentence stating that behaviour:
`'is append-only: the database itself refuses UPDATE and DELETE'`. Do not test
private functions or assert on internal calls.

### T2 — A bug fix arrives with a regression test — and you check its premise

The test must fail on the old code. If the test's conclusion rests on an
assumption, prove the assumption separately. Example from this repo: the leak
test concludes "the delete succeeded, so the handle was closed". That is only
meaningful if an open handle really blocks deletion — which was checked
directly (it does: `EBUSY`) before the test was trusted.

### T3 — Test the failure paths

For every function that acquires a resource or parses input, there is a test
that feeds it bad input and a test that makes it fail after acquisition.

### T4 — Use the real store

Do not mock the database. Open a real store in `fs.mkdtempSync(…)`, and in
`afterEach` close it and remove the directory. A leaked handle fails the
cleanup on Windows, which is a feature: it is how the D2 bug was found.

### T5 — Tests pass on Windows and Linux

Use `path.join`, `os.tmpdir()`, and LF. Never hard-code `/tmp` or a separator.

A test that needs a shell command takes it from
`@lilcaddie/testing` and **never launches `node`** as a
stand-in. On the machine this was developed on, `node.exe` was measured
crashing at startup (exit code `0xC0000005`) in about 0.2–0.9% of launches
under parallel load. That made the suite fail roughly one run in six until the
tests stopped launching it. A flaky test is a bug in the test: find the cause,
do not retry it away.

A test file whose tests run shell commands, git or whole lilcaddie commands
calls `allowLongTests()` from `@lilcaddie/testing` once, at the top. Such a test takes three to six seconds on
its own and passes the five a test gets by default whenever the machine is
busy. A test that times out is not only one failure: what it started goes on
running, and can write into the directory of the test after it. Never give a
single test a limit of its own, and never raise the limit to hide a test that
hangs: a hang still fails, a minute later.

### T6 — Assert on the cause, not the wrapper

When asserting that something was refused, assert **why**, via `errorChain` or
`isLilCaddieError(e, code)`. `toThrow()` alone passes for a syntax error too.

_Enforced by: **review** (all of §4); the existing tests are the worked examples._

---

## §5 Procedures

### Changing the database schema

1. Edit `packages/core/src/store/schema.ts`.
2. `pnpm --filter @lilcaddie/core db:generate`.
3. Read the generated SQL. Do not edit it (N4).
4. For triggers, virtual tables or anything else Drizzle cannot express:
   `pnpm --filter @lilcaddie/core exec drizzle-kit generate --custom --name=<name>`
   and write the SQL in the file it creates.
5. Add or extend a test in `store.test.ts` that proves the new object exists
   and behaves.
6. `pnpm verify`.

The ledger schema (`events`) is the most expensive thing in this repository to
change after data exists. **Ask the user before changing it.**

### When a check fails

1. Read the whole message, including `cause` and the rule id.
2. Find the cause in the code. Assume the check has found something real; in
   this repo it nearly always has. The one time a rule was wrong about runtime
   behaviour — it called a guard around `JSON.stringify(undefined)` unnecessary,
   because the library types say that call returns `string` when it actually
   returns `undefined` — the fix was still to restructure the code so the type
   system could see the guard, not to silence the rule.
3. Fix the code (N1).
4. If the same class of mistake could exist elsewhere, look for it there too.
5. If it revealed a bug, add a regression test (T2).
6. Re-run the check, then `pnpm verify`.

---

## §6 Definition of done

Before you report a change as finished, every line is true:

- [ ] `pnpm verify` exits 0, run after the last edit (N2).
- [ ] No check was disabled, relaxed, skipped or deleted (N1).
- [ ] Every external input I touched is parsed, not cast (D1).
- [ ] Every resource I acquire is released on every path, and a test covers the
      failure path (D2, T3).
- [ ] Every error I throw has a code and a hint, and keeps its cause (D6).
- [ ] Every state change writes its event and its projection in one
      transaction (D8).
- [ ] No fact is stated in two places (R1). I searched before writing a helper (R2).
- [ ] Outputs, time and repetition are bounded (D10).
- [ ] New behaviour has a test; a bug fix has a regression test (T1, T2).
- [ ] No comment that narrates or restates; one only where the code would
      confuse without it (G9).
- [ ] My report says what I ran, what failed along the way, and what I did not
      verify (N3).

---

## §7 Enforcement map

What the tools actually check. Each lint entry was observed failing on a
deliberate violation when the rule was added, and again when lint moved from
ESLint to Oxlint. `restricted-syntax` and `naming-convention` are the two
rules of the `lilcaddie` plugin in `packages/oxlint-config`; the rest are
Oxlint's own.

| Rule | Mechanism                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------- |
| N1   | `lilcaddie-no-inline-config`, `ban-ts-comment`                                                                   |
| G1   | `restricted-syntax` (default export, namespace), `no-namespace`                                                  |
| G2   | `naming-convention`                                                                                              |
| G3   | `consistent-type-definitions`, `prefer-readonly`                                                                 |
| G4   | `restricted-syntax` (const enum)                                                                                 |
| G5   | `restricted-syntax` (`#private`), `explicit-member-accessibility`                                                |
| G6   | `restricted-syntax` (`for…in`), `eqeqeq`, `no-var`, `prefer-const`                                               |
| G7   | `no-explicit-any`, `no-non-null-assertion`, `array-type`, `consistent-type-imports`                              |
| G8   | `only-throw-error`; tsc `useUnknownInCatchVariables`                                                             |
| D1   | `restricted-syntax` (`JSON.parse(…) as T`)                                                                       |
| D4   | `switch-exhaustiveness-check`; tsc `noFallthroughCasesInSwitch`, `noImplicitReturns`                             |
| D5   | `strict-boolean-expressions`                                                                                     |
| D6   | `only-throw-error`, `no-floating-promises`, `no-misused-promises`                                                |
| D7   | tsc `noUncheckedIndexedAccess`; `no-non-null-assertion`                                                          |
| D9   | `no-restricted-properties` (`Date.now`, `Math.random`), `restricted-syntax` (`new Date()`)                       |
| R1   | `no-restricted-properties` (`process.env`), `no-duplicate-type-constituents`, `no-duplicate-imports`             |
| —    | tsc `strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature` |

Not machine-enforced, and therefore yours to check: **N2, N3, N5, G9, D2, D3,
D8 (beyond the `Tx` type), D10, D11, D12, R2–R5, and all of §4.**
