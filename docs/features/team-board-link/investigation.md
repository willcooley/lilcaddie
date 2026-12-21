# A piece of work names where it came from — investigation

Read at commit `d2388e8` (develop), in the checkout
`looprig.team-board-link`. `pnpm verify` exits 0 there before any edit.

## How it works today

A piece is a row of `work_items` (`packages/core/src/store/schema.ts`,
`workItems`, line 248). Its columns are the goal, the loop, what it waits
on, its status, who added it, the claim (`claimed_by`, `claimed_agent`,
`claimed_at`, `claim_expires`), the run, a note, a `version` for
compare-and-swap, and `event_seq`, the ledger event that added it. Nothing
says where a piece came from. The table has one index, on status and
creation time, and none that is unique.

`addWork` in `packages/core/src/work/work.ts` (line 164) takes a parsed
`workInputSchema` value (`goal`, `loop`, `dependsOn`, a strict object) and
a context of `actor` and `proposed`. It checks that what the piece waits
on exists, redacts the goal with `withoutSecrets`, appends one
`work.added` event whose payload is `{id, goal, loop, dependsOn, status}`,
and inserts the row with that event's `seq` and time. It runs inside a
`Tx`; the caller opens it.

The one caller is `Engine.addWork` in
`packages/core/src/engine/engine.ts` (line 603). It parses the input with
`parseInput(workInputSchema, …)`, decides `proposed` from the actor and
the agent marker in the environment, and calls `addWork` inside
`store.write`. Three things call the engine's method: `work add` in
`apps/cli/src/commands/work.ts`, `work_propose` in `apps/mcp/src/server.ts`
(line 809), and the tests. Because `workInputSchema` is strict, a caller
that passes a key it does not name is refused today.

A piece is read as a `WorkItem` (`work.ts`, line 55), built by `toItem`
from the row. `listWork` and `getWork` return it. It is shown in four
places:

- `apps/cli/src/commands/work.ts`: `workLine` (line 41) prints one line a
  piece; `workJson` (line 23) builds the `--json` document, with the goal
  and the note wrapped by `agentText` from `apps/cli/src/json.ts`.
- `apps/mcp/src/server.ts`: `workLine` (line 107) prints one line a piece
  for `work_list`, `work_propose` and the claim tools.
- `packages/viewer/src/work.ts`: `queueView` (line 223) maps each
  `WorkItem` to a `QueueItemView`, whose shape is `queueItemSchema` in
  `packages/viewer/src/api.ts` (line 531).
- `packages/viewer/src/web/work_page.tsx`: `QueueItem` (line 257) draws a
  card with a badge for the state, the goal, and one line of small print:
  the id, when and by whom it was filed, who holds it, what it waits on.

The ledger's kinds are the `EVENT_KINDS` tuple in
`packages/core/src/store/ledger.ts` (line 17); the `work.*` family has
five members and no `work.synced`. `appendEvent` takes any payload and
stores it as canonical JSON. No code reads a `work.added` payload back
today: a search for `work.added` outside tests finds only `addWork`, the
tuple and `conformance.ts`.

`runConformance` in `packages/core/src/engine/conformance.ts` has a
`PROJECTIONS` table (line 46) with a row for `work_items` and
`work.added`. `projectionsMatch` (line 233) checks two things for each:
that every row's `event_seq` points at an event of that kind, and that
every such event has a row. It compares no column with a payload, for any
table.

Migrations are generated: `packages/core/package.json` has
`db:generate` as `drizzle-kit generate`, and `packages/core/drizzle/`
holds `0000` to `0012` with `meta/`. The last, `0012_work_claim_holder.sql`,
is two `ALTER TABLE work_items ADD` statements, the most similar change
to this one: it added `claimed_agent` and `claimed_at`, both nullable, and
`agentHolds` in `work.ts` reads a null `claimed_at` as a claim made before
the change.

## Relevant code

To change:

- `packages/core/src/store/schema.ts` — `workItems`, `WORK_STATUSES`: the
  three columns and the source tuple go beside them.
- `packages/core/drizzle/` — the next migration and `meta/`, from
  `db:generate` only.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS`: gains `work.synced`.
- `packages/core/src/work/work.ts` — `addWork`, `WorkItem`, `toItem`.
- `packages/core/src/engine/engine.ts` — `Engine.addWork`, line 603.
- `packages/core/src/engine/conformance.ts` — `PROJECTIONS`,
  `projectionsMatch`: where a check of the columns against the event
  would sit.
- `apps/cli/src/commands/work.ts` — `workLine`, `workJson`.
- `apps/mcp/src/server.ts` — `workLine`.
- `packages/viewer/src/api.ts` — `queueItemSchema`.
- `packages/viewer/src/work.ts` — `queueView`.
- `packages/viewer/src/web/work_page.tsx` — `QueueItem`.
- `packages/core/src/store/store.test.ts`, `packages/core/src/work/work.test.ts`,
  `packages/core/src/engine/` conformance tests, `apps/cli` and `apps/mcp`
  tests, `packages/viewer/src/work.test.ts` — how each area is tested
  today: real stores in a temporary folder.
- `packages/core/src/work/README.md`, `packages/core/src/store/README.md`,
  `docs/GUIDE.md` (the queue's section near line 2190, the command table
  near 3530, the status table),
  `packages/viewer/src/docs/sections/commands.ts` (line 230).

To call and not write again:

- `withoutSecrets`, `canonicalJson`, `nowIso`, `newId`, `truncate`,
  `LilCaddieError` from `@lilcaddie/shared`.
- `appendEvent`, `parsePayload` in `packages/core/src/store/ledger.ts`.
- `swap` and `requireWork` in `work.ts`, for a later step's changes.
- `oneLine` as both `workLine` functions use it; `agentText` in
  `apps/cli/src/json.ts`.
- `ErrorCode` in `packages/shared/src/errors.ts` already has
  `E_INVALID_INPUT` and `E_CONCURRENT`; no code for "already there" exists
  under another name (searched for `E_EXISTS`, `E_DUPLICATE`, `E_CONFLICT`:
  only `E_CURSOR_CONFLICT` and `E_SYNC_CONFLICT`, which mean other things).
- `uniqueIndex` is already imported in `schema.ts` and used for
  `run_sessions`.

Searched for and not found: `source` or `external` on a piece, `seenHash`,
`work.synced`, `WORK_SOURCES`, anything named `board`.

## Constraints

- (a) Source is grouped by the part of the engine it serves:
  `packages/core/src/work/work.ts`, `packages/core/src/store/schema.ts`.
- (b) A test sits beside the code it tests:
  `packages/core/src/work/work.test.ts`,
  `packages/core/src/store/store.test.ts`.
- (c) Files are lower case with underscores, tests end `.test.ts`:
  `packages/core/src/project/queue_drive.ts`,
  `packages/viewer/src/web/work_page.tsx`.
- (d) Code used by more than one package lives in `packages/shared`
  (`packages/shared/src/errors.ts`, `packages/shared/src/redact.ts`);
  inside core, in the folder that owns the fact (`store/ledger.ts`).
- (e) `core` imports `shared`, never the reverse; `apps/cli`, `apps/mcp`
  and `packages/viewer` import `core`; no package imports an app.
- N4: the migration and `drizzle/meta` come from `db:generate`, never by
  hand. D8: the row and its `work.added` event are one transaction, as
  `addWork` already is. D1: a payload read back from `events` is parsed
  with a schema. R1: the sources are one `as const` tuple, and the row
  type comes from the Drizzle schema. No column of `events` changes.
- SQLite adds a `NOT NULL` column to a table that has rows only with a
  default, so `source` needs one for stores that exist.
- `workInputSchema` is what `work add` and `work_propose` parse; whatever
  carries an issue name must not become reachable from them (AC-24).
- `QueueItemView` crosses from the server to the page as JSON parsed by
  `queueItemSchema`, so a new field is added in both places or the page
  does not see it.
- The feature loop protects `**/*.test.*` after the tests phase: tests
  are written there and not changed while building.

## Unknowns

- What `drizzle-kit generate` writes for a unique index on a nullable
  column, and whether it asks a question at the terminal when a column is
  added. Running it in the build phase shows both.
- Whether a store written by the released 0.1.5 opens under the new
  build. No such store is at hand in this checkout; the plan asks for
  this to be tried for real, and the migration test covers only a store
  made by the current migrations.
- The branch `feat/edit-checks-waivers-detector` in the main checkout has
  an uncommitted change to `packages/core/drizzle/meta/_journal.json` and
  `schema.ts`. If it adds a migration numbered `0013`, the two branches
  will each have one, and whichever merges second must generate again. I
  did not read that branch's change.
- Disagreement to note: the team board plan says the files to touch
  include `packages/viewer/src/work.ts` "and the `--json` document for
  the queue" and names `conformance.ts` as holding "the new columns to
  the event that added the piece". Today `conformance.ts` compares no
  column of any table with a payload, so that check is new in kind, not
  an extension of one that exists.
