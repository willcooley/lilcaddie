# A piece of work names where it came from — impact

## Files and modules touched

| File or module                                                                                                                                                             | New, changed or removed | What depends on it                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/store/schema.ts`                                                                                                                                        | changed                 | Every module of core that reads a table; `WorkItemRow` is used by `work/work.ts`                                        |
| `packages/core/drizzle/0013_*.sql` and `meta/`                                                                                                                             | new, generated          | `openStore` applies every migration to every store when it is opened                                                    |
| `packages/core/src/store/ledger.ts`                                                                                                                                        | changed                 | `EventKind` is used across core, and by the viewer's wording of events                                                  |
| `packages/core/src/work/work.ts`                                                                                                                                           | changed                 | `engine/engine.ts`, `engine/report.ts`, `project/beside.ts`, `project/project.ts`, `project/queue_drive.ts`, `index.ts` |
| `packages/core/src/engine/engine.ts`                                                                                                                                       | changed                 | The CLI, the MCP server, the viewer and most of core's tests, through `Engine`                                          |
| `packages/core/src/engine/conformance.ts`                                                                                                                                  | changed                 | `lilcaddie conformance`, `doctor`, and the tests of both                                                                |
| `apps/cli/src/commands/work.ts`                                                                                                                                            | changed                 | `lilcaddie work …`; anything a person has scripted against `work list --json`                                           |
| `apps/mcp/src/server.ts`                                                                                                                                                   | changed                 | Every agent that calls `work_list`, `work_propose`, `work_claim`                                                        |
| `packages/viewer/src/api.ts`                                                                                                                                               | changed                 | The viewer's server and its page: both parse `queueItemSchema`                                                          |
| `packages/viewer/src/work.ts`                                                                                                                                              | changed                 | The Work page's data                                                                                                    |
| `packages/viewer/src/web/work_page.tsx`                                                                                                                                    | changed                 | The Work page                                                                                                           |
| Tests beside each of the above                                                                                                                                             | new and changed         | `pnpm verify`                                                                                                           |
| `packages/core/src/work/README.md`, `store/README.md`, `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `docs/design/team-board.md`, `team-board-plan.md` | changed and new         | `site/docs.html`, generated from the sections by the build                                                              |

## Behaviour that changes

- `work list --json` gains two keys on every piece, `source` and
  `external`. A reader that refuses unknown keys would break; a reader
  that ignores them sees no change.
- A linked piece's line gains the issue it names, at the command line, in
  `work_list` and on the Work page. No linked piece can exist until the
  next step, so nobody sees this yet except in a test.
- A local piece is shown exactly as before (AC-19).
- A store opened by the new build gains three columns and one index on
  `work_items`. This happens once, when it is first opened.
- `lilcaddie conformance` checks one more thing, and passes on every
  store that has only local pieces.
- The ledger knows one more kind of event, `work.synced`. Nothing writes
  it yet.

## Risks

| Risk                                                                                                    | Likelihood | Effect                                                                                      | How it will be caught                                                                                                                          |
| ------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| The migration fails on a store that has rows (a `NOT NULL` column without a default)                    | low        | high: the store does not open                                                               | A test in `store.test.ts` that builds a store at migration 0012 with pieces in it, applies the new one, and lists the pieces as local (AC-3)   |
| An older build opens a store the new build has migrated (one-way)                                       | medium     | medium: what an older build does with a journal it does not know was not established        | Said in the report and the guide; the person tries a 0.1.5 store under the new build, and the reverse is named as not tried                    |
| Another branch also adds a migration numbered 0013                                                      | medium     | medium: whichever merges second must generate again; a hand merge of `meta/` would break N4 | Said in the report; `db:generate` is run again after a rebase, never merged by hand                                                            |
| An old `work.added` payload, with no `source`, is read as broken by the new conformance check           | medium     | high: conformance fails on every existing store                                             | A test that writes a payload in the old shape and runs conformance (AC-4, AC-21)                                                               |
| An agent or a person finds a way to file a piece that names an issue, and so plants a "linked" piece    | low        | high: later steps trust the link                                                            | Tests that `work add` and `work_propose` refuse an issue name (AC-24); the strict input schema is left strict                                  |
| Two additions of one issue both succeed                                                                 | low        | high: one issue worked on twice                                                             | The unique index, and a test that inserts the second row past the check and sees it refused (AC-7, AC-8)                                       |
| An issue name with control characters or line breaks reaches a terminal, an agent's context or the page | low        | medium                                                                                      | The form `owner/name#number` is checked by a pattern before anything is stored (AC-13); the lines print it through `oneLine` as they do a goal |
| The page and the server disagree on `QueueItemView`                                                     | low        | medium: the Work page shows nothing                                                         | The viewer's tests parse what the server gives with `queueItemSchema`; a screenshot in the verify phase                                        |
| `work.synced` shows as raw text where events are worded for a person                                    | medium     | low: nothing writes it in this step                                                         | The investigation found no wording table that must list every kind; the plan checks again where the viewer words events                        |

## Data and migrations

- **One-way.** One generated migration on `work_items`: `source` (text,
  not null, default `local`), `external` (text, null), `seen_hash` (text,
  null), and a unique index on `external`. Existing rows become `local`
  with no issue name. No row is rewritten and nothing is deleted.
- `EVENT_KINDS` gains `work.synced`. No column of `events` changes, and
  no stored event is rewritten.
- `work.added` payloads written from now on carry `source`, `external`
  and `seenHash`; payloads already stored do not, and are read as local.
- No configuration changes in this step.

## Rollback

Reverting the commit removes the code. The three columns and the index
stay in any store the new build has opened: SQLite keeps them, the older
code never names them, and `source` has a default so an older build's
inserts still succeed. What an older build's migrator does on meeting a
journal entry it does not have was not established; if it refuses, the
way back is a store from before, or going forward with a migration that
drops the columns. The ledger is unaffected either way while nothing has
written a `work.synced` event; once one exists, an older build would not
know its kind.
