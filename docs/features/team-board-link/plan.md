# A piece of work names where it came from — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the
  code. AC-1 to AC-14 and AC-24 fall in `work/work.ts` and
  `engine/engine.ts`; AC-3 also in the migration; AC-15 and AC-16 in
  `apps/cli/src/commands/work.ts`; AC-17 in `apps/mcp/src/server.ts`;
  AC-18 in the viewer's three files; AC-20 and AC-21 in
  `engine/conformance.ts`; AC-22 and AC-23 in `store/ledger.ts` and
  `work/work.ts`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a
  task below. The two risks no criterion covers (an older build meeting a
  migrated store; another branch adding a migration with the same number)
  cannot be tested here and are covered by T-24, which writes them where
  the person will read them. No conflicts.
- research.md against investigation.md: the recommended OPT-2 (a plain
  unique index on the nullable column, plus the check in code) fits:
  `uniqueIndex` is already imported in `schema.ts`. OPT-1 is kept as the
  check that gives the message; OPT-3 is not used. No conflicts.
- Names: the spec says "issue name" and "seen hash"; the code will say
  `external` and `seenHash` (`seen_hash`), as the agreed design does.
- Unknowns carried forward: what `drizzle-kit generate` writes for the
  index, found by running it in T-3; whether a 0.1.5 store opens under
  the new build, which is the person's trial; the other branch's
  migration, which is said in the report.
- review.md R-1, R-2, R-3: answered by T-30 to T-36 below. The Work page
  said the same false thing as R-1 names in the command line, so T-35
  answers it there too.
- review.md R-4: left. The plan's words about `E_CONCURRENT` stay as the
  owner gave them; `docs/design/team-board.md` says under "What was
  built" why no such code exists.
- review.md R-5: left. `ParsedWorkLink` follows `ParsedWorkInput` beside
  it, which is exported the same way.
- review.md, second visit, R-6 to R-15: answered by T-37 to T-49 below.
  R-16 is a missing test and is answered in `tests.md`; no code changes
  for it.
- review.md, third visit: R-17, R-18, R-20 and R-21 are answered by T-50
  to T-55 below. R-16 is answered in `tests.md` and changes no code.
  R-19 is left for the verification phase, which looks at the Work page
  in a browser: the page has no rendering tests of any kind.

## Approach

The store comes first, because everything else reads the row type it
makes: the source tuple and the three columns in `schema.ts`, the
generated migration, and the new event kind. Then the engine's unit,
which owns the rule: the shapes a link and the two payloads are parsed
by, adding a linked piece, the refusals, and the conformance check. The
three units that show a piece (command line, agent tools, dashboard) each
own their files and depend only on the engine's unit, so U-3, U-4 and U-5
can be built at the same time. The documents come last, since they say
what was built. An issue name can reach the engine only through a new
method that no command and no tool calls; the input schema that `work
add` and `work_propose` parse stays strict and unchanged, which is how
AC-24 holds.

## Work units

### U-1 The store

Files: `packages/core/src/store/schema.ts`, `packages/core/drizzle/0013_work_source.sql`, `packages/core/drizzle/meta/0013_snapshot.json`, `packages/core/drizzle/meta/_journal.json`, `packages/core/src/store/ledger.ts`, `packages/core/src/store/README.md`
Depends on: none

- [x] T-1 [AC-5] [AC-9] Add `WORK_SOURCES = ['local', 'github'] as const` and its type beside `WORK_STATUSES` (`packages/core/src/store/schema.ts`)
- [x] T-2 [AC-3] [AC-5] [AC-8] Add to `workItems` the columns `source` (not null, default `local`, from `WORK_SOURCES`), `external` (null) and `seenHash` as `seen_hash` (null), with `uniqueIndex('work_items_external')` on `external` (`packages/core/src/store/schema.ts`)
- [x] T-3 [AC-3] Generate the migration with `pnpm --filter @lilcaddie/core db:generate --name work_source`, changing nothing in it by hand (`packages/core/drizzle/0013_work_source.sql`, `packages/core/drizzle/meta/0013_snapshot.json`, `packages/core/drizzle/meta/_journal.json`)
- [x] T-4 [AC-22] Add `'work.synced'` to `EVENT_KINDS` after `'work.closed'` (`packages/core/src/store/ledger.ts`)
- [x] T-5 [AC-5] [AC-22] Say in the store's README what the three columns hold and what `work.synced` records (`packages/core/src/store/README.md`)
- [x] T-53 [R-18] Say in the store's README that the index compares the name as written (`packages/core/src/store/README.md`)

### U-2 The queue's rule

Files: `packages/core/src/work/work.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/conformance.ts`, `packages/core/src/work/README.md`
Depends on: U-1

- [x] T-6 [AC-13] [AC-14] Add `workLinkSchema`, a strict object of `source: 'github'`, `external` (the pattern `owner/name#number`, at most `MAX_EXTERNAL_CHARS = 200`) and `seenHash` (64 lower-case hexadecimal digits), with its type (`packages/core/src/work/work.ts`)
- [x] T-7 [AC-4] [AC-9] Add `workAddedSchema` for a `work.added` payload, whose `source` comes from `WORK_SOURCES` with the default `local` and whose `external` and `seenHash` default to null (`packages/core/src/work/work.ts`)
- [x] T-8 [AC-22] [AC-23] Add `WORK_SYNC_FINDINGS = ['changed', 'closed', 'reopened'] as const` and `workSyncedSchema`, a strict object of a work id and one finding (`packages/core/src/work/work.ts`)
- [x] T-9 [AC-1] [AC-2] [AC-5] [AC-6] Give `addWork` an optional `link` in its context: write `source`, `external` and `seenHash` in the `work.added` payload and in the row, `local` and nulls where there is no link; its one caller is `Engine.addWork` (`packages/core/src/work/work.ts`)
- [x] T-10 [AC-7] In `addWork`, before anything is written, look for a piece with the same `external` and refuse with `E_INVALID_INPUT`, naming that piece's id, with a hint to list the queue (`packages/core/src/work/work.ts`)
- [x] T-11 [AC-8] In `addWork`, keep the check for the issue name and the insert in the caller's one transaction, with a comment saying the unique index is what refuses a writer that does not come through `addWork` (`packages/core/src/work/work.ts`)
- [x] T-12 [AC-16] [AC-19] Add `source` and `external` to `WorkItem` and to `toItem` (`packages/core/src/work/work.ts`)
- [x] T-13 [AC-5] [AC-10] [AC-11] [AC-12] [AC-24] Add `Engine.addLinkedWork(input, link)`, which parses the input with `workInputSchema` and the link with `workLinkSchema` through `parseInput`, and adds the piece as `proposed` in one `store.write`; leave `Engine.addWork` and `workInputSchema` as they are (`packages/core/src/engine/engine.ts`)
- [x] T-14 [AC-20] [AC-21] Add a conformance check that reads each piece's `work.added` payload with `parsePayload` and `workAddedSchema`, and reports a piece whose `source`, `external` or `seen_hash` differs from it, or whose payload does not parse, reading at most `MAX_WORK_CHECKED = 10_000` pieces (`packages/core/src/engine/conformance.ts`)
- [x] T-15 [AC-5] [AC-7] Say in the folder's README what a linked piece is, who can add one, and that one issue has one piece (`packages/core/src/work/README.md`)
- [x] T-30 [R-2] Add `fromIssue(item)`, which gives ` · from <issue name>` through `oneLine` for a linked piece and nothing for a local one, beside `WorkItem` (`packages/core/src/work/work.ts`)
- [x] T-31 [R-3] Remove the type `WorkSyncFinding`, which nothing uses (`packages/core/src/work/work.ts`)
- [x] T-37 [R-6] In `workLinkSchema`, turn the owner and the name of an issue name to lower case as it is parsed, so the row, the event and the index hold one form (`packages/core/src/work/work.ts`)
- [x] T-38 [R-7] In the source check, require the `work.added` payload's `id` to be the row's (`packages/core/src/engine/conformance.ts`)
- [x] T-39 [R-8] In the source check, read one piece more than the limit, and fail saying how many of how many were compared when not all were (`packages/core/src/engine/conformance.ts`)
- [x] T-40 [R-10] Say in the refusal of a claim on a proposed piece that it is a proposal, not that an agent filed it (`packages/core/src/work/work.ts`)
- [x] T-41 [R-12] In `addWork`, make a piece with a link proposed whatever the caller says (`packages/core/src/work/work.ts`)
- [x] T-42 [R-13] Use `workIdSchema` for the ids in `workInputSchema` (`packages/core/src/work/work.ts`)
- [x] T-43 [R-14] Say in the comment on `addLinkedWork` why the piece is proposed, not who calls it (`packages/core/src/engine/engine.ts`)
- [x] T-44 [R-15] Say `1 piece agrees` of one piece in the source check's detail (`packages/core/src/engine/conformance.ts`)
- [x] T-50 [R-17] [R-20] In the source check, compare every piece, a page of pieces at a time in the order of their ids, reading a piece whose event is missing and counting it as differing, so there is no ceiling and no second count (`packages/core/src/engine/conformance.ts`)
- [x] T-51 [R-18] In `addWork`, turn the issue name to lower case itself, and say in the comment that the index compares the name as written (`packages/core/src/work/work.ts`)
- [x] T-52 [R-18] Say in the folder's README that the index compares the name as written and that the source check reports a row that differs from its event (`packages/core/src/work/README.md`)

### U-3 The command line

Files: `apps/cli/src/commands/work.ts`
Depends on: U-2

- [x] T-16 [AC-15] [AC-19] In `workLine`, add ` · from <issue name>` after the loop for a linked piece, through `oneLine`, with nothing added for a local piece (`apps/cli/src/commands/work.ts`)
- [x] T-17 [AC-16] In `workJson`, add `source` and `external` (`apps/cli/src/commands/work.ts`)
- [x] T-32 [R-1] In `workLine`, say of a proposed piece that names an issue `proposed; waits for a person to accept it`, keeping `by an agent` for a local one (`apps/cli/src/commands/work.ts`)
- [x] T-33 [R-2] In `workLine`, call `fromIssue` for the issue's words (`apps/cli/src/commands/work.ts`)

### U-4 The agent's tools

Files: `apps/mcp/src/server.ts`
Depends on: U-2

- [x] T-18 [AC-17] [AC-19] In `workLine`, add ` · from <issue name>` after the loop for a linked piece, through `oneLine`, with nothing added for a local piece (`apps/mcp/src/server.ts`)
- [x] T-34 [R-2] In `workLine`, call `fromIssue` for the issue's words (`apps/mcp/src/server.ts`)

### U-5 The dashboard

Files: `packages/viewer/src/api.ts`, `packages/viewer/src/work.ts`, `packages/viewer/src/web/work_page.tsx`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/howto.ts`, `packages/viewer/src/docs/sections/terms.ts`, `packages/viewer/src/web/plain.ts`, `site/docs.html`, `site/index.html`
Depends on: U-2

- [x] T-19 [AC-18] Add `external`, a string or null, to `queueItemSchema` (`packages/viewer/src/api.ts`)
- [x] T-20 [AC-18] Carry `external` from the `WorkItem` in `queueView` (`packages/viewer/src/work.ts`)
- [x] T-21 [AC-18] [AC-19] In `QueueItem`, show a badge reading `from <issue name>` beside the loop's badge for a linked piece, as text and not as a link, with nothing added for a local piece (`packages/viewer/src/web/work_page.tsx`)
- [x] T-22 [AC-15] [AC-16] Say in the command reference's `work list` row that a piece taken in from an issue names it, in the line and in `--json` (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-23 [AC-15] Let the build write the guide's page again from the sections, changing nothing in it by hand (`site/docs.html`)
- [x] T-28 [AC-20] Add the tenth check, `C10`, to the list of conformance checks in the security section, in the words of its title, then write the guide's page again by its script (`packages/viewer/src/docs/sections/security.ts`, `site/docs.html`)
- [x] T-35 [R-1] On the Work page, label a proposed piece that names an issue `Proposed`, and say of proposed pieces only that they cannot be taken until accepted, since not every one was filed by an agent (`packages/viewer/src/web/work_page.tsx`)
- [x] T-45 [R-11] Add `queueWords(state, external)` and `issueWords(external)` to the page's plain words, and have the Work page call them for the label and the badge (`packages/viewer/src/web/plain.ts`, `packages/viewer/src/web/work_page.tsx`)
- [x] T-46 [R-14] Remove the comment on the constant the label no longer needs (`packages/viewer/src/web/work_page.tsx`)
- [x] T-47 [R-9] Say ten numbered checks, not nine, in the guide's sections and on the project's page, then write the guide's page again by its script (`packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/howto.ts`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/terms.ts`, `site/index.html`, `site/docs.html`)

### U-6 The documents

Files: `docs/GUIDE.md`, `docs/design/team-board.md`, `docs/design/team-board-plan.md`, `docs/README.md`
Depends on: U-3, U-4, U-5

- [x] T-24 [AC-3] [AC-15] [AC-16] Bring the guide up to date: the queue's section, the `work list` rows of both command tables, and one row in the status table saying what is built, what it was tested with, and in bold what has not been tried: a 0.1.5 store under the new build, an older build on a migrated store, and anything that reads GitHub (`docs/GUIDE.md`)
- [x] T-25 [AC-5] Add the agreed design with its status line saying what the owner agreed on 2026-12-13, and a "What was built" heading for this step saying where it differs from the design (`docs/design/team-board.md`)
- [x] T-26 [AC-5] Add the plan the design names, with its status line brought up to date (`docs/design/team-board-plan.md`)
- [x] T-27 [AC-5] List the two design documents in the index of documents (`docs/README.md`)
- [x] T-29 [AC-20] Add the tenth check, `C10`, to the guide's table of conformance checks (`docs/GUIDE.md`)
- [x] T-36 [R-1] Correct the guide's example line of a linked piece to `proposed; waits for a person to accept it` (`docs/GUIDE.md`)
- [x] T-48 [R-9] Say ten numbered checks, not nine (`docs/GUIDE.md`)
- [x] T-49 [R-6] [R-8] [R-12] Say under "What was built" that an issue's name is kept in lower case, that the source check fails when it could not compare every piece, and that a piece with a link is proposed whoever adds it (`docs/design/team-board.md`)
- [x] T-54 [R-21] Say of `work accept` that it accepts a proposal, in both places (`docs/GUIDE.md`)
- [x] T-55 [R-17] Say under "What was built" that the source check compares every piece, in pages, in place of what it says of 10,000 (`docs/design/team-board.md`)
