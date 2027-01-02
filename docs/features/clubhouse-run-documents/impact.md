# Clubhouse run documents — impact

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `W/` for `apps/clubhouse-web/src/`, and `F/` for `packages/core/src/forward/`.

## Files and modules touched

| File or module                                                                   | New, changed or removed                                                                            | What depends on it                                                                     |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `packages/core/src/engine/run_documents.ts`                                      | new: which files are a run's documents, moved down from the viewer                                 | `F/document_set.ts`, `Engine`, through it the viewer                                   |
| `packages/viewer/src/documents.ts`                                               | changed: reads that rule from core                                                                 | the viewer's `server.ts` and `snapshot.ts`; what they give stays the same              |
| `F/setting.ts`                                                                   | changed: the setting gains `documents`                                                             | `F/send.ts`, `F/deliveries.ts`, `F/link.ts`, `engine.ts`                               |
| `F/document_set.ts`                                                              | new: a run's documents as they leave, and the list a preview prints                                | `F/send.ts`, `engine.ts`                                                               |
| `F/send.ts`                                                                      | changed: sends the set after the record was taken                                                  | every change of a run, `clubhouse send`                                                |
| `F/deliveries.ts`, `packages/core/src/store/schema.ts`, `packages/core/drizzle/` | changed: a sending remembers what became of its documents, in three columns of `record_deliveries` | `F/send.ts`, `clubhouse sent`, `apps/cli/src/commands/sandbox.ts` (reads `SentRecord`) |
| `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`               | changed: the engine's face                                                                         | the command line, the viewer                                                           |
| `apps/cli/src/commands/clubhouse.ts`                                             | changed: `clubhouse documents`, `preview --documents`, `sent`                                      | people and agents at a terminal                                                        |
| `apps/clubhouse-api/src/main/resources/db/migration/V9__run_documents.sql`       | new                                                                                                | the server's storage                                                                   |
| `A/document/`                                                                    | new: the form of a set, its store, its routes                                                      | checkouts, the page                                                                    |
| `A/record/SignedBodies.kt`, `A/record/RecordRoutes.kt`                           | the reading of a signed body moves to a file of its own, for both routes                           | every record received                                                                  |
| `A/checkout/CheckoutLock.kt`, `A/record/RecordStore.kt`                          | the lock of a linked checkout moves to a file of its own, for both stores                          | every record kept                                                                      |
| `A/access/AccessRules.kt`                                                        | changed: one address checkouts call, two that signed-in people read                                | every request                                                                          |
| `W/api/clubhouse_api.ts`, `W/routing/addresses.ts`, `W/app/pages.tsx`            | changed                                                                                            | the page                                                                               |
| `W/features/runs/run_documents.tsx`, `W/features/runs/document_page.tsx`         | new                                                                                                | a run's page, a document's page                                                        |
| `W/features/runs/run_page.tsx`, `W/features/runs/run_parts.tsx`                  | changed                                                                                            | the runs' pages; tickets, projects and the board import `run_parts.tsx`                |
| the documents listed under "Relevant code" of the investigation                  | changed                                                                                            | readers                                                                                |

`map_affected` was not asked: the lilcaddie MCP server of this session is bound to another checkout. The third column is from searches of the code.

## Behaviour that changes

- Nothing, for a repository where nobody switches documents on: no request is made, no file is read.
- With documents on, a sending of a run's record is followed by a second request that carries the text of the run's documents, unless the server already took the same. The contents of files leave the machine for the first time.
- A sending whose record was taken stays "waiting" while its documents could not be delivered, and the record is sent again with them at the next try; the server answers a record it holds as kept.
- `.lilcaddie/clubhouse.json` may hold `documents`. A lilcaddie older than this change refuses such a file and sends nothing until it is updated, saying so.
- Changing the setting needs `lilcaddie trust` again before anything is sent, as a change of level does.
- A checkout's store on the server fills with its documents as with its records, so a checkout near its quota is refused sooner.
- A run's page gains a section "Documents" and asks the server a second question when it is opened. There is a page for one document.

## Risks

| Risk                                                                                                              | Likelihood | Effect | How it will be caught                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documents leave although nobody chose it: a default that is on, a level taken for the choice, a set sent at `off` | low        | high   | Tests of AC-3, AC-6 and AC-7 that send against a stand-in server and see no request for documents; the security review reads `F/send.ts` for every path to the request |
| An agent switches documents on                                                                                    | low        | high   | Test of AC-4; and a setting changed by hand is untrusted, so nothing is sent: a new case of the test of `readinessOf`                                                  |
| A file outside the repository is read and sent, through a recorded name or a link in the run's folder             | medium     | high   | Tests of AC-12 with names that climb, absolute names and a link that leaves the root                                                                                   |
| A secret written into a document reaches the server                                                               | medium     | high   | Test of AC-17; the guide says that only recognised forms are replaced, and that the choice is the owner's for that reason                                              |
| Work slows down because documents go out at every phase                                                           | medium     | medium | Test of AC-50 that the same set is not sent twice; a measure of the time on the built program                                                                          |
| A checkout fills the server with documents                                                                        | medium     | medium | Tests of AC-30, AC-33, AC-34 and AC-35                                                                                                                                 |
| A document acts as part of the page                                                                               | low        | high   | Test of AC-46 that a document holding `<script>` and `<img onerror>` is shown as those characters; the page's content security policy stays as it is                   |
| A person reads documents of a run no project shows them                                                           | low        | high   | Tests of AC-39 and AC-40, for the list and for the text                                                                                                                |
| The record is sent but the documents never are, and nobody notices                                                | medium     | low    | Tests of AC-21, AC-22 and AC-24                                                                                                                                        |
| Moving the rule for a run's documents changes what the local viewer lists                                         | low        | medium | The viewer's `documents.test.ts` runs unchanged against the moved rule                                                                                                 |
| Sending a record again for the sake of its documents is refused, or counted twice against the quota               | low        | medium | A test that sends both twice and then reads `stored_bytes`                                                                                                             |
| Moving the reading of a body or the lock changes how a record is received                                         | low        | high   | The record's own server tests run unchanged                                                                                                                            |

No new dependency is added.

## Data and migrations

- The server: `V9__run_documents.sql` adds two tables, `document_sets` and `run_documents`. It changes no table that exists and no row. `checkouts.stored_bytes` then counts documents too. **One-way**: an applied migration is not edited.
- lilcaddie: one generated Drizzle migration, `0018`, adds three columns that may be empty to `record_deliveries`: how many documents the server holds with a sending, the server's answer where it refused them, and a digest by which the same set is known again. **One-way**: the columns stay. The `events` table is not changed. `record.sent` gains a payload field, `documents`, a count, which is not among the fields kept at `results`.
- `.lilcaddie/clubhouse.json` gains an optional field. A file without it reads as "off".
- **One-way**: text that left a machine cannot be called back. That is why the choice is a person's, per repository, and off by default.

## Rollback

- Before release: revert the commits. A test database is made anew by its tests.
- After release, for one repository: `lilcaddie clubhouse documents off`, then `lilcaddie trust`. Nothing more is sent. What was sent stays on the server; removing it is an administrator's work in the database, which the README is to say.
- For a server: an older server refuses the new address, and lilcaddie records the documents as refused and keeps the record as sent. An older server refuses to start against a database that holds `V9`, as with any migration here; the README says how to go back a version.
- For lilcaddie: an older lilcaddie refuses a `clubhouse.json` that holds `documents` and sends nothing. Removing the field from the file, and trusting it again, puts that right.
