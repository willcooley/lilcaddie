# Notifications from Clubhouse — architecture

`S/` is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`.

## Approach

The transaction that keeps a record writes one row more where the record shows a new wait and the server has an address. A thread of the server's own looks every two seconds for the row that is due first, posts its message, and drops the row or puts it off. So a record waits for the storage alone, never for the place; a message outlives a stop of the server; and one thread keeps messages apart. A new folder, `wait`, holds all of it, as `ticket` holds what tickets need.

## Components

- `S/http/ThisMachine.kt` — whether the host of an address is this machine, moved out of `CompanySignIn.kt` as it is. New.
- `S/access/CompanySignIn.kt` — calls the moved function. Changed.
- `S/wait/Webhook.kt` — the address the server was given, and one post to it. New.
- `S/wait/WaitStore.kt` — the rows of waits to be told. New.
- `S/wait/WaitText.kt` — the message of a wait. New.
- `S/wait/WaitTeller.kt` — the thread that posts what is due. New.
- `S/record/RunWait.kt` — the wait a record shows. New.
- `S/record/RecordStore.kt` — `keep` begins the wait. Changed.
- `V8__waits_to_tell.sql` — the table. New.
- `application.yaml`, `compose.yaml` — the setting. Changed.
- `README.md` of the server, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md` — changed.

`WaitText.kt` holds the name as the message writes it, and `WaitStore` stores the phase in that form, since a payload may hold a text of any length, or characters the database does not take.

## File placement

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ThisMachine.kt` — used by: access and wait. Kind: source. Role: a question about an address. Copies: `S/http/ServerAddressText.kt`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/Webhook.kt` — used by: wait only. Kind: source. Role: calls another server. Copies: `S/access/CompanySignIn.kt`, in the folder of what it serves.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitStore.kt` — used by: wait and record. Kind: source. Role: a store. Copies: `S/ticket/TicketStore.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitText.kt` — used by: wait only. Kind: source. Role: writes a text. Copies: `S/ticket/TicketText.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitTeller.kt` — used by: Spring alone. Kind: source. Role: runs by itself once the server started. Copies: `S/install/MigrationStep.kt`, a component that acts at the start.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunWait.kt` — used by: record only. Kind: source. Role: reads one thing out of a record. Copies: `S/record/NamedTicket.kt`, beside it.
- `apps/clubhouse-api/src/main/resources/db/migration/V8__waits_to_tell.sql` — used by: Flyway. Kind: source. Role: a stored-data definition. Copies: `V6` and `V7`, beside it.

## Data flow

1. The server starts. `Webhook` reads the address and is the one place that checks it: its length, that it is an address, its scheme and host, its port, and that it holds no name, password or fragment. Whoever sets the server's environment decides on it, and nobody else can. A wrong one stops the start.
2. When the server is ready, `WaitTeller` starts its thread and logs the host. Without an address it drops the rows left from before and starts nothing. The step that prepares the storage ends before that moment, so it posts nothing.
3. A checkout sends a record. As today, `SenderProof` decides whose it is, and `readRecord` and `checkRecord` check it: 32 MiB and 20,000 events at most.
4. `RecordStore.keep` keeps it, in one transaction that holds the lock on the checkout's row. `waitIn` goes over the events once. Where the run's state is `escalated` and its last `run.escalated` is not among the events held before, that is a new wait, known by the event's number. `WaitStore.begin` writes the row, or takes the place of the run's earlier one, due now. The phase's name, which comes from outside, is written in the allowed characters and cut to 100 here.
5. Every two seconds the thread asks `WaitStore.due`. In one transaction it drops the due rows whose run no longer waits or whose checkout is revoked, and reads the one due first, with the names, and at most five keys of tickets.
6. `waitText` makes the message: under 1,000 characters, but for the server's own address in it.
7. `Webhook.post` sends it, with 10 seconds for the whole exchange. The answer comes from outside: of it only the status is read; its body is thrown away as it comes and ends with the 10 seconds.
8. Taken: the row is deleted. Not taken: the row is put off, or deleted after the sixth try. Both statements name the wait by its event as well as its run. So where a record began a later wait of the same run meanwhile, neither touches it.

There is one thread, so no two posts happen at once. Two servers on one storage could each post the same message; the specification assumes one.

## Decisions

- **D-1** Use OPT-1: a table, a thread and the JDK's client, with no new dependency. Why: the row has to be written in the record's transaction, and there is one kind of work. Reversible: yes.
- **D-2** Keep the waits to be told in a table of their own, by a new migration. Why: a message has to outlive a stop of the server. Reversible: no, one-way: as with each migration before it, going back to the version before means a backup.
- **D-3** A wait is known by the number of the event that began it. Why: two waits with no record between them are then two, and a record sent again, or at the other level, begins none. Reversible: yes.
- **D-4** One row to a run, which a later wait takes over. Why: the message of an earlier wait is of no use by then. Reversible: yes.
- **D-5** The message is one field, `text`, with names in letters, digits and a few marks alone. Why: most chats take it, and no chat gives those characters a meaning, so no chat's own escaping is needed. Reversible: yes.
- **D-6** Read the address as a secret. Why: whoever holds it can post, and the reader of ordinary settings shows what was written. Reversible: yes.
- **D-7** Plain `http://` to this machine alone. Why: the address is a secret, and would cross the network in the clear. It is the rule the identity provider's address already has. Reversible: yes.
- **D-8** Look every two seconds rather than wake the thread when a record is kept. Why: the same look finds what is due again later, and after a start; it costs one small query. Reversible: yes.

## Alternatives rejected

- OPT-2, `db-scheduler`: rejected because it adds a dependency and a table in its own form for one kind of work.
- OPT-3, Quartz: rejected because it adds a set of tables and settings far beyond the need.
- OPT-4, a chat's own client: rejected because it serves one chat, and keeps nothing when the server is stopped.
