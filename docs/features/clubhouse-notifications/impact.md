# Notifications from Clubhouse — impact

`S/` is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `T/` is the same under `src/test`.

## Files and modules touched

| File or module                                                                        | New, changed or removed | What depends on it                                                        |
| ------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------- |
| `S/wait/` (the setting, the table's reader and writer, the text, the posting)         | new                     | `S/record/RecordStore.kt`                                                 |
| `S/record/RecordStore.kt`                                                             | changed                 | Every record received, and every page that lists runs                     |
| `S/record/` (which wait a record shows)                                               | new file                | `RecordStore.keep`                                                        |
| `src/main/resources/db/migration/V8__waits_to_tell.sql`                               | new                     | Every start of the server, which refuses another storage                  |
| `src/main/resources/application.yaml`, `compose.yaml`                                 | changed                 | Every installation                                                        |
| `T/record/RepeatCheckInHeap.kt`, `T/PackageImportsTest.kt`, `T/install/*`             | changed                 | The tests                                                                 |
| `apps/clubhouse-api/README.md`, `docs/GUIDE.md`, `ARCHITECTURE.md`, `THREAT_MODEL.md` | changed                 | Readers; `packages/viewer/src/docs/docs.test.ts` holds parts of the guide |

## Behaviour that changes

- A server given the new setting posts to its address. One without it does what it did.
- Every installation has to prepare its storage once more; until then the server says so and does not start.
- With the setting, keeping a record that shows a new wait writes one row more.

## Risks

| Risk                                                                                   | Likelihood | Effect                                                  | How it will be caught                                                                                |
| -------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| R-1 A slow place holds up a record or the start or the end of the server               | medium     | Checkouts wait, or are refused                          | A test with a place that never answers (AC-12, AC-13); the posting has a thread of its own           |
| R-2 The address, which lets anybody post to the chat, is written in a log or an answer | medium     | Others post in the server's name                        | Tests that search everything the server logs for the address's path (AC-22, AC-23, AC-24)            |
| R-3 Words of a record reach people a project is not open to                            | low        | Private text leaks                                      | A test with a marker in the goal, the reason and the ticket's title (AC-5)                           |
| R-4 A name in a record calls everybody in the channel, or draws a link of its own      | medium     | A checkout uses the chat for its own ends               | A test with names in the chats' own marks (AC-9, AC-10)                                              |
| R-5 One wait gives many messages, or a wait none                                       | medium     | The channel is muted, or nobody comes                   | Tests of further records, a second wait, a record sent again, and a stop between (AC-6, AC-7, AC-19) |
| R-6 Messages about waits that are over, after a place comes back                       | medium     | People come for nothing                                 | Tests of a run that went on and of a checkout revoked (AC-17, AC-18)                                 |
| R-7 The setting makes the server call an address inside the organisation               | low        | Whoever sets it can already do anything with the server | The security phase; no answer or page takes an address                                               |
| R-8 A failure of the thread ends it, and no message is posted again until a new start  | medium     | Silence nobody notices                                  | A test where the storage fails once and the next message still comes                                 |

## Data and migrations

A new table holds one row for each run that waits and was not told yet: the run, the wait, the phase's name, how often it was tried, and when it is due. A row goes when the message was taken, was given up, or the wait is over. The migration is one-way, as each one before it: going back means a backup. A new setting, `CLUBHOUSE_WEBHOOK`, is empty where not given.

## Rollback

Leave the setting empty and start the server again: nothing is posted, and waits that were due are dropped. To take the version back, restore a backup made before it, as `apps/clubhouse-api/README.md` says of every version that changes the storage.
