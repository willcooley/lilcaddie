# A piece of work names where it came from — architecture

## Approach

A piece's source is three more columns on the row it already has, written
in the same transaction and the same `work.added` event that add it
today. Nothing new stands beside the queue: `addWork` gains an optional
link, the engine gains one method that passes it, and the four places
that show a piece read two more fields from the `WorkItem` they already
read. The rule that one issue has one piece is held twice, on purpose: a
check in `addWork` that can say which piece has the issue, and a unique
index that holds whatever the check misses. The shapes that outside data
is read by (a link, a `work.added` payload, a `work.synced` payload) are
zod schemas in `work.ts`, beside the input schema that is already there.

## Components

- `packages/core/src/store/schema.ts` — `WORK_SOURCES`, three columns and
  a unique index on `workItems`. Changed.
- `packages/core/drizzle/0013_work_source.sql` — the migration, generated.
  New.
- `packages/core/drizzle/meta/0013_snapshot.json` — the generator's
  picture of the schema after it, generated. New.
- `packages/core/drizzle/meta/_journal.json` — gains the entry, generated.
  Changed.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS` gains
  `work.synced`. Changed.
- `packages/core/src/work/work.ts` — `workLinkSchema`, `workAddedSchema`,
  `workSyncedSchema`; `addWork` takes a link; `WorkItem` carries `source`
  and `external`. Changed. `addWork` accepts every call it accepts today
  and returns the same; with no link it writes a local piece, and it can
  now also fail with `E_INVALID_INPUT` for an issue already named, only
  when a link is given.
- `packages/core/src/engine/engine.ts` — `Engine.addLinkedWork`. Changed.
  `Engine.addWork` is untouched.
- `packages/core/src/engine/conformance.ts` — one more check: a piece's
  source agrees with the event that added it. Changed.
- `apps/cli/src/commands/work.ts`, `apps/mcp/src/server.ts` — the lines
  and the `--json` document. Changed.
- `packages/viewer/src/api.ts`, `packages/viewer/src/work.ts`,
  `packages/viewer/src/web/work_page.tsx` — `external` on a queue item,
  and its badge. Changed.
- `docs/design/team-board.md`, `docs/design/team-board-plan.md` — the
  agreed design and its plan. New.
- The READMEs, the guide and the docs section named in the plan. Changed.

## File placement

- `packages/core/drizzle/0013_work_source.sql` — used by: the store only.
  Kind: generated output. Role: a migration. Copies:
  `packages/core/drizzle/0012_work_claim_holder.sql`, beside it; written
  by `drizzle-kit generate`.
- `packages/core/drizzle/meta/0013_snapshot.json` — used by: the
  generator only. Kind: generated output. Role: a migration's snapshot.
  Copies: `packages/core/drizzle/meta/0012_snapshot.json`, beside it.
- `docs/design/team-board.md` — used by: people and agents reading the
  design. Kind: document. Role: a design to agree. Copies:
  `docs/design/away-queue.md`, beside it.
- `docs/design/team-board-plan.md` — used by: an agent building a step.
  Kind: document. Role: the plan a design names. Copies:
  `docs/design/away-queue.md`, beside it.

No new source file: the three schemas are one job with `workInputSchema`
(the shapes a piece is read by) and change for the same reason.

## Data flow

Adding a linked piece, which in this step only a test asks for:

1. A caller inside the process calls `Engine.addLinkedWork(input, link)`.
   No command and no tool reaches it. Both arguments are outside data to
   the engine: `parseInput(workInputSchema, input)` checks the goal (at
   most `MAX_GOAL_CHARS`, 2,000), the loop and what it waits on (at most
   20), and `parseInput(workLinkSchema, link)` checks the source, the
   issue name (the pattern, at most 200 characters) and the seen hash (64
   hexadecimal digits). These two calls are the one place the input is
   checked. Who may act: anyone who holds an `Engine`; the piece lands
   `proposed` whoever asks, so a person's `work accept` is still what
   makes it work to be done.
2. `store.write` opens one transaction. Inside it `addWork` checks what
   the piece waits on, then selects a piece with the same `external`; if
   there is one it throws, naming it, and nothing is written.
3. `addWork` redacts the goal with `withoutSecrets`, appends `work.added`
   with `{id, goal, loop, dependsOn, status, source, external, seenHash}`
   and inserts the row with the same three values and the event's `seq`.
4. Two callers at the same moment: the store's write is one SQLite
   transaction begun `immediate` (`store.ts`), so the select of step 2
   and the insert of step 3 are one step, across processes too: the
   second caller waits, then finds the piece and is refused as in step 2.
   The unique index holds any writer that does not come through
   `addWork`; such a write fails with SQLite's own error and is rolled
   back.
5. `getWork` reads the row back as a `WorkItem` with `source` and
   `external`.

Listing: `listWork` reads at most `MAX_WORK_LISTED` (500) rows, as now,
and `toItem` copies the two fields. The command line and the agent's tool
print an issue name through `oneLine`; the dashboard's server gives at
most 100 pieces, as now, parsed on the page by `queueItemSchema`.

Conformance: the new check reads the pieces and their `work.added`
events with one join, at most `MAX_WORK_CHECKED` rows (10,000), and
parses each payload with `parsePayload` and `workAddedSchema`. A payload
from before this change has no `source` and parses as local with nulls,
which is what its row holds. Past the limit the check says how many it
read.

## Decisions

- **D-1** Use OPT-2: a plain unique index on the nullable `external`,
  with the check in `addWork` for the message. Why: the rule is then in
  the table, holds for any writer and any race, and uses what `schema.ts`
  already uses. Reversible: yes, by dropping the index in a later
  migration.
- **D-2** Three columns on `work_items` by one generated migration,
  `source` not null with the default `local`. Why: it is the agreed
  design, a default is what lets SQLite add the column to a table with
  rows, and existing pieces become local with no rewrite. Reversible:
  **no, one-way**: a store the new build has opened keeps the columns.
  The owner said yes to this migration on 2026-12-13.
- **D-3** A linked piece is added through a new engine method,
  `addLinkedWork`, and `workInputSchema` stays as it is. Why: `work add`
  and `work_propose` parse `workInputSchema`, which is strict, so an
  issue name cannot arrive through them (AC-24); adding the link to that
  schema would make it reachable by an agent. Reversible: yes.
- **D-4** A linked piece is always added as `proposed`. Why: the owner's
  decision 1 is that the label only makes an issue eligible, and a goal
  from an issue is a goal a stranger may have written. Reversible: yes.
- **D-5** A refusal for an issue already named is `E_INVALID_INPUT`. The
  index's own refusal is not given a code: `store.write` begins its
  transaction `immediate`, so `addWork` cannot reach it, and code for a
  path that cannot be reached could not be tested. Why: the code exists
  and means this. Reversible: yes.
- **D-6** The seen hash is kept and recorded but shown nowhere. Why: no
  criterion asks for it to be shown, and it means nothing to a reader.
  Reversible: yes.
- **D-7** Conformance compares the three columns with the event's
  payload, as a new check beside `projectionsMatch`. Why: the existing
  check compares only `event_seq`, and the criterion is about the
  columns. It is the first check that compares a column with a payload.
  Reversible: yes.
- **D-8** The issue name is shown as text, ` · from owner/name#12` in a
  line and a badge on the page, and is never a link. Why: this step knows
  no address for it, and an address built from stored text is something
  to design with the step that reads GitHub. Reversible: yes.

## Alternatives rejected

- OPT-1, the check in code only: rejected as the whole answer because a
  second writer or a second process would not be held to it. Its check is
  kept inside D-1, for the message.
- OPT-3, a partial unique index: rejected because it gives the same
  result here as OPT-2, and what the generator writes for it was not
  confirmed.
- A new table for links: rejected because a piece has at most one link
  and the design agreed columns.
- A new file `work/link.ts` for the schemas: rejected because they are
  one job with the input schema already in `work.ts`.
