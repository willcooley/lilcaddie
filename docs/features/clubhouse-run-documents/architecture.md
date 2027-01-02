# Clubhouse run documents — architecture

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `W/` for `apps/clubhouse-web/src/`, and `F/` for `packages/core/src/forward/`.

## Approach

A run's documents travel in a request of their own, after the server took the run's record (OPT-1). The record, its seal and its mark stay exactly as they are. Whether the second request is made at all is a field of the repository's Clubhouse setting that only a person writes, false unless they do; and it is not made where the server already took the same documents, since a record goes out at every phase and an agent waits for it. The rule for which files are a run's documents moves from the local viewer into core, so that the viewer and the sending read one rule. The server receives a set as it receives a record: proven by the same two headers, limited by address and by checkout, read within the same memory and time, counted against the same quota. It keeps the latest set of a run in two tables and gives it to whoever may see the run. The page shows a document as text.

## Components

lilcaddie:

- `packages/core/src/engine/run_documents.ts` — which files are a run's documents, and reading one. New; the rule and its limits move here from the viewer.
- `packages/viewer/src/documents.ts` — the local viewer's list and text, built on that rule. Changed: it takes what it took and gives what it gave.
- `F/setting.ts` — the setting gains `documents`; `setDocuments` writes it. Changed: a file without the field reads as before.
- `F/document_set.ts` — a run's set as it leaves, and the lines of its preview. New.
- `F/send.ts` — sends the set after the record. Changed: with documents off, no path differs from today's.
- `F/deliveries.ts`, `packages/core/src/store/schema.ts`, `packages/core/drizzle/0018_record_documents.sql` with its snapshot and the journal — a sending remembers its documents. Changed; the migration is generated.
- `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts` — the engine's face. Changed.
- `apps/cli/src/commands/clubhouse.ts` — `clubhouse documents`, `preview --documents`, `sent`. Changed.

The server:

- `apps/clubhouse-api/src/main/resources/db/migration/V9__run_documents.sql` — the tables `document_sets` and `run_documents`. New.
- `A/checkout/CheckoutLock.kt` — the lock of a linked checkout's row. New; moved out of `RecordStore.kt` unchanged.
- `A/record/SignedBodies.kt` — reads the body a proven sender signed. New; moved out of `RecordRoutes.kt`.
- `A/record/RecordStore.kt`, `A/record/RecordRoutes.kt` — call the two. Changed: every record is received, kept and refused as before, in the same words.
- `A/document/DocumentSet.kt` — the form of a set, and reading one from a body. New.
- `A/document/DocumentStore.kt` — the sets, in the storage. New.
- `A/document/DocumentRoutes.kt` — the address checkouts send to, and the two people read. New.
- `A/access/AccessRules.kt` — three addresses. Changed.

The page:

- `W/api/clubhouse_api.ts`, `W/routing/addresses.ts` — two calls, one address. Changed.
- `W/features/runs/run_parts.tsx` — `WrittenText` can show a whole file. Changed: every use of today draws what it drew.
- `W/features/runs/run_documents.tsx` — the section "Documents" of a run's page. New.
- `W/features/runs/document_page.tsx` — the page of one document. New.
- `W/app/pages.tsx`, `W/features/runs/run_page.tsx` — the page's place in the list, and the section's place. Changed.

Documents: `F/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md`, `site/docs.html` (generated), `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md`. Changed.

### The tables

`document_sets`: `checkout_id` and `run_id` (together a run that exists; the key), `received_at`, `bytes` (of the body as it was sent, which is what counts against the quota), `left_out` (JSON text: a list of `file` and `why`, at most 1,000).

`run_documents`: `checkout_id`, `run_id` (together a set that exists), `position` (from 0, the order sent), `file` (at most 400 characters), `body` (text), `bytes`. The key is checkout, run and file.

`record_deliveries` gains `documents` (how many the server holds with that sending), `documents_answer` (why it refused them) and `documents_digest`, each empty where there is nothing to say.

## File placement

- `packages/core/src/engine/run_documents.ts` — used by: `forward` and, through `Engine`, the viewer. Kind: source. Role: reads something of a run from its events and the checkout's files. Copies: `packages/core/src/engine/run_artifacts.ts`, beside it; `engine` is where what a run wrote is known, and `forward` may import it.
- `packages/core/src/forward/document_set.ts` — used by: `forward` only. Kind: source. Role: builds what leaves the machine. Copies: `packages/core/src/forward/record.ts`, beside it.
- `packages/core/drizzle/0018_record_documents.sql` — used by: the store. Kind: generated. Role: a migration. Copies: `packages/core/drizzle/0017_clubhouse.sql`, where Drizzle writes it.
- `packages/core/drizzle/meta/0018_snapshot.json` — used by: Drizzle. Kind: generated. Role: the schema after that migration. Copies: `packages/core/drizzle/meta/0017_snapshot.json`.
- `apps/clubhouse-api/src/main/resources/db/migration/V9__run_documents.sql` — used by: the storage. Kind: source. Role: a migration. Copies: `apps/clubhouse-api/src/main/resources/db/migration/V8__waits_to_tell.sql`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutLock.kt` — used by: `record` and `document`. Kind: source. Role: a query on the checkouts. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/Membership.kt` in being an extension of `JdbcClient` two stores share; in `checkout`, whose table it locks.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SignedBodies.kt` — used by: `record` and `document`. Kind: source. Role: reads a request's body within limits. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`, beside it; it stays in `record`, which `document` imports for the sender's proof too.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/document/DocumentSet.kt` — used by: `document` only. Kind: source. Role: reads and checks what a checkout sent. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/ReceivedRecord.kt`; in a package of its own because documents are no part of a record.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/document/DocumentStore.kt` — used by: `document` only. Kind: source. Role: a store. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/document/DocumentRoutes.kt` — used by: checkouts and the page. Kind: source. Role: routes. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`.
- `apps/clubhouse-web/src/features/runs/run_documents.tsx` — used by: `run_page.tsx`. Kind: source. Role: a part of a page. Copies: `apps/clubhouse-web/src/features/runs/run_acts.tsx`, beside it.
- `apps/clubhouse-web/src/features/runs/document_page.tsx` — used by: `app/pages.tsx`. Kind: source. Role: a page. Copies: `apps/clubhouse-web/src/features/runs/run_page.tsx`, beside it.

## Data flow

Choosing:

1. A person runs `lilcaddie clubhouse documents on`. `setDocuments` refuses anyone else with `assertHuman`, checks the word, and writes `"documents": true` beside the level. The file is one a person trusts, so `readinessOf` holds every sending until they ran `lilcaddie trust`. The setting's strict schema is the one place the field is checked.

Sending:

2. A run changes and its record is queued and sent, as today. `sendWaiting` claims the row, so one process at a time sends for a run, for at most the claim's 30 seconds. Nothing about the record changes.
3. Where the server took the record, documents are on, and the run is in this checkout's tables, `attemptSend` asks `documentSetOf` for the run's set. On every other path no document is read.
4. `runDocuments` lists the files: those the run's last 500 `artifact.rendered` events name, then the text files of the run's folders, each walked at most 3 deep and 500 entries. Names from the record are checked here: one that is absolute or climbs is dropped, and by `isInside` a file whose real path leaves the repository, so a link in the folder leads nowhere.
5. `documentSetOf` takes each in order. Past 80: `number`, unread. A name the server would refuse: `name`. More than 512 KiB: `size`, unread. A NUL byte or bytes that are not UTF-8: `not-text`. Unreadable now: `gone`. Each text goes through `withoutSecrets`, which keeps at most its first 200,000 characters and says how many it dropped. Then documents are dropped from the end as `set-size` until the body is at most 16 MiB. At most 1,000 names are said to be left out. A run with nothing listed gives no set.
6. The digest of the server's address, the checkout's id and the body's own digest tells one set from another. Where it is that of the last set the server took for the run (`lastDocuments`), no request is made and the sending keeps that count.
7. Otherwise the set is posted to `/api/documents` with `proofHeaders` over its bytes, within what is left of the one limit of time: the message names the server, the checkout, the body's digest and length and the time, so a set cannot be sent to another server, altered, or sent by another checkout.
8. The outcome joins the attempt. Kept: the count the server answered, checked by a schema. No answer, 429, 5xx, a wrong address or a wrong time: the attempt is `waiting`, and says that the record was taken and the documents were not; the row is claimed again at the next sending, the record goes again, which the server answers as kept, and then the set. Any other refusal: the attempt is `sent`, with the server's words, cut and cleaned as every answer is.
9. `settleClaim` writes the columns with the rest, in the transaction that emits `record.sent` with the count. `clubhouse sent` prints them.

Receiving:

10. `DocumentRoutes.receive` counts the request by its address, proves the sender (`SenderProof.prove`: this decides whether the caller may write), counts it by checkout with a limit of this route's own, and takes one of its upload slots here: the steps of `RecordRoutes.receive`, in its order. A refusal of a set is not kept as a refusal of a record: lilcaddie keeps it, and `clubhouse sent` shows it.
11. `SignedBodies` refuses a stated length over 16 MiB before reading, reads within `RecordMemory` and the longest time of an upload, and compares length and digest with the signed ones.
12. `readDocumentSet` is where the body is checked, once: canonical JSON of exactly the agreed fields and format, a run id of lilcaddie's form, at most 80 documents and 1,000 names left out, each document's name a relative path of at most 400 characters without `..`, a backslash or an unseen character and not twice, each text at most 512 KiB and without NUL or half a surrogate pair, each `why` one of the six.
13. `DocumentStore.keep` runs in one transaction. It locks the checkout's row where it is linked, as `RecordStore.keep` does, so a set and a record of one checkout come one wholly after the other. No row: 403. No such run: 409. It changes `stored_bytes` by the new set's bytes less the old set's in one statement conditional on the quota; where that changes nothing, the answer is the quota's refusal and the old set stays. Then it deletes the old rows and writes the new.

Reading:

14. The run's page asks `GET …/runs/{run}/documents` beside the run itself. `AccessRules` lets any signed-in role; `CheckoutStore.find(checkout, caller.seenBy)` decides whether this caller sees the checkout, and the answer is 404 where not. It gives at most 80 names and 1,000 left out; no text, and the run's record is not checked again for it.
15. A document's page asks `GET …/documents/text?file=…`, judged the same way. The name is compared with stored names only; it never reaches a file system. The text, at most 512 KiB, is given as a JSON string.
16. `DocumentPage` shows the text through `WrittenText`, as an element's children, keeping line breaks and spacing. Nothing is made into markup.

## Decisions

- **D-1** Use OPT-1: a set is sent in a request of its own after the record. Why: the record, its seal and its mark do not change, and "off" means the request is never made. Reversible: yes.
- **D-2** Keep the choice as a field of `.lilcaddie/clubhouse.json`, false by default, written only by a person. Why: the owner chose a switch per repository apart from the level; the file travels with the repository and is already one a person trusts. Reversible: yes.
- **D-3** Send the text of files from a machine at all. Why: it is the feature. It is recorded because it is the first time contents of the repository's files leave, and because recognised secrets are replaced but nothing proves a document holds none. Reversible: no; what was sent is not called back.
- **D-4** Keep sets in two tables of the server, added by migration `V9`. Why: at most 16 MiB a run, bounded by the quota, in the one database the server has. Reversible: no; an applied migration is not edited.
- **D-5** Add three columns to lilcaddie's `record_deliveries` by a generated migration. Why: `clubhouse sent` must say what became of the documents, and the row of the sending is where the rest of that is. The `events` table does not change. Reversible: no; the columns stay.
- **D-6** Move the rule for a run's documents into core. Why: core may not import the viewer, and two copies of a rule that decides what leaves the machine would drift. Reversible: yes.
- **D-7** Let whoever sees a run read its documents, the reader included. Why: the choice of what leaves is made in the repository; a second right on the server would be a second place to get it wrong. Reversible: yes.
- **D-8** Keep only the latest set of a run. Why: the specification asks for no history, and the quota then counts one set a run. Reversible: yes.
- **D-9** Hold a sending as waiting while its documents could not be delivered, and send the record again with them. Why: one row and one retry for both, and the server already answers a record it holds as kept. Reversible: yes.
- **D-10** Send documents with every record, but not a set the server took already. Why: a person asked to approve a run needs its documents then and not at its end, and an agent waits for each sending. Reversible: yes.
- **D-11** Read a run's documents with a request of their own, not as part of the run's answer. Why: the run's answer checks the whole record again and stays as it is. Reversible: yes.

## Alternatives rejected

- OPT-2, documents inside the record: a record's form is checked alike on both sides and takes no new part; a document edited after the run would change the run's mark; and every phase would send them again.
- OPT-3, a file store beside the server: a second thing to run, back up and give keys to, for what the database holds within the quota.
- OPT-4, drawing Markdown on the page: a parser and a sanitizer are dependencies the owner is asked about first, and the specification shows text. The stored text allows it later.
- Sending documents only when a run ends or comes to wait for a person: fewer sendings, but a second rule of when, and the digest already makes an unchanged set free.
- A second delivery row for a set: two queues to claim and settle, and an order between them to keep.
- Looking for secrets in a long document piece by piece, so that none of it is cut: a secret that lies across two pieces would be missed.
- A right of its own to read documents on the server: the owner chose where the choice is made, in the repository.
