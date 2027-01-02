# Clubhouse run documents — plan

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `W/` for `apps/clubhouse-web/src/`, and `F/` for `packages/core/src/forward/`. Every `Files:` line gives whole paths.

## Review of inputs

- spec.md against investigation.md: every criterion has a place. The rule for which files are a run's documents exists only in the viewer and moves into core (constraint b). AC-19 to AC-25 and AC-50 land in `attemptSend` and `settleClaim`; AC-26 to AC-35 in a new package of the server that receives as `RecordRoutes.receive` does; AC-36 to AC-42 read through the check `RecordRoutes.checkedFor` makes of who sees a checkout. AC-36 says "when a run is opened": the page asks for a run's documents with a request of their own beside the run's, so that the run's own answer does not change. No conflicts.
- spec.md against impact.md: every risk has a criterion and a task but three that are held by tests that stay as they are: what the local viewer lists, a record received as before after the reading of a body moves, and one kept as before after the lock moves. The time a sending takes is measured in verification. No conflicts.
- research.md against investigation.md: OPT-1 fits. `sendMessage` signs a digest and a length, whatever the body is (constraint d), and the quota is one number changed under the checkout's lock (constraint e). No conflicts.
- impact.md speaks of a "store" of a checkout and spec.md of "what the checkout may store": both are the quota of the investigation.
- Unknowns carried forward: how long a set takes is measured once built. It blocks no criterion: a set not delivered in time waits (AC-21).

## Approach

lilcaddie's side and the server's side meet only in the form of a set and the address it is sent to, both fixed here, so they can be built at the same time. On lilcaddie's side the rule for a run's documents, the setting and the table come first and touch no common file; the set is built on the first; sending on all; the engine's face, the command line and the viewer last. On the server the storage and the parts records share come first, then the store, then the routes. The page's client and addresses come before its two new components, and the wiring last. U-1, U-2, U-3, U-8, U-9 and U-12 can start together.

This feature is built on the notifications branch, which adds the server's migration `V8`, joined with the page sorted into folders.

A set is one object in canonical JSON, sent with `POST /api/documents` and the two headers a record is sent with:

```json
{
  "documents": [{"file": "docs/features/csv-export/spec.md", "text": "…"}],
  "format": "lilcaddie.documents/1",
  "leftOut": [{"file": "docs/features/csv-export/shot.md", "why": "size"}],
  "run": "r_…"
}
```

`why` is one of `size`, `not-text`, `number`, `gone`, `name`, `set-size`. The server answers 200 with `{"documents": <how many it kept>}`.

What signed-in people read:

| Address                                               | Gives                                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /api/checkouts/{c}/runs/{r}/documents`           | `receivedAt`, or null where no set was received; `documents`: `file`, `bytes`; `leftOut`: `file`, `why`; 404 |
| `GET /api/checkouts/{c}/runs/{r}/documents/text?file` | `file`, `text`; 404                                                                                          |

## Work units

### U-1 Which files are a run's documents

Files: `packages/core/src/engine/run_documents.ts`
Depends on: none

- [x] T-1 [AC-10] Add `runDocuments`, which lists the files a run's `artifact.rendered` events name, as `documentsView` lists them today (`packages/core/src/engine/run_documents.ts`)
- [x] T-2 [AC-11] List after them the text files under the run's own folders of documents, to the same depth and number of entries (`packages/core/src/engine/run_documents.ts`)
- [x] T-3 [AC-12] Leave out a recorded name that is absolute or climbs out of the repository, and by `isInside` a file whose real path is outside it (`packages/core/src/engine/run_documents.ts`)
- [x] T-4 [AC-15] Give the files in the viewer's order, with the limits `MAX_DOCUMENTS` and `MAX_DOCUMENT_BYTES` as exported constants (`packages/core/src/engine/run_documents.ts`)
- [x] T-5 [AC-16] Add `readRunDocument`, which gives the bytes of one listed file, or says that it is gone or too large (`packages/core/src/engine/run_documents.ts`)
- [x] T-85 [AC-53] Name a rendered file whose recorded name is longer than the server takes, so that the set can name it as left out, which the live check found missing (`packages/core/src/engine/run_documents.ts`)

### U-2 The choice

Files: `packages/core/src/forward/setting.ts`
Depends on: none

- [x] T-6 [AC-3] Add `documents`, true or false, to the setting's schema, given as false where the file does not say (`F/setting.ts`)
- [x] T-7 [AC-1] [AC-2] Add `setDocuments`, which writes the choice for the word `on` or `off` with `changeFile` (`F/setting.ts`)
- [x] T-8 [AC-4] Refuse in `setDocuments` anyone who is not a person, with `assertHuman`, before the file is read (`F/setting.ts`)
- [x] T-9 [AC-5] Refuse in `setDocuments` any other word with `E_INVALID_INPUT`, naming the two it takes (`F/setting.ts`)

### U-3 What a sending remembers

Files: `packages/core/src/store/schema.ts`, `packages/core/drizzle/0018_record_documents.sql`, `packages/core/drizzle/meta/0018_snapshot.json`, `packages/core/drizzle/meta/_journal.json`, `packages/core/src/forward/deliveries.ts`
Depends on: none

- [x] T-10 [AC-24] [AC-50] Add to `recordDeliveries` three columns that may be empty: `documents`, a count, `documents_answer`, a text, and `documents_digest`, a text (`packages/core/src/store/schema.ts`)
- [x] T-11 [AC-24] Generate the migration with `pnpm --filter @lilcaddie/core db:generate --name record_documents`, never by hand (`packages/core/drizzle/0018_record_documents.sql`, `packages/core/drizzle/meta/0018_snapshot.json`, `packages/core/drizzle/meta/_journal.json`)
- [x] T-12 [AC-24] [AC-22] Add the count and the refusal to `Attempt`, written by `settleClaim`, and to `SentRecord`, given by `sentRecords` (`F/deliveries.ts`)
- [x] T-13 [AC-24] Put the count of documents in the payload of `record.sent` (`F/deliveries.ts`)
- [x] T-14 [AC-50] Add `lastDocuments`, the digest and count of the set of a run the server took last (`F/deliveries.ts`)

### U-4 The set that leaves

Files: `packages/core/src/forward/document_set.ts`
Depends on: U-1

- [x] T-15 [AC-19] Add `documentSetOf`, which gives the set of a run as the bytes to send, in canonical JSON, with how many documents it holds (`F/document_set.ts`)
- [x] T-16 [AC-13] Leave out, as `size`, a document of more than `MAX_DOCUMENT_BYTES`, on disk or as it would be sent (`F/document_set.ts`)
- [x] T-17 [AC-14] Leave out, as `not-text`, a document that holds a NUL byte or is not UTF-8 (`F/document_set.ts`)
- [x] T-18 [AC-15] Leave out, as `number`, each document past the first `MAX_DOCUMENTS` (`F/document_set.ts`)
- [x] T-19 [AC-16] Leave out, as `gone`, a document that cannot be read when its turn comes (`F/document_set.ts`)
- [x] T-20 [AC-53] Leave out, as `name`, a document whose name the server would not take, giving the name cleaned by `toldText` (`F/document_set.ts`)
- [x] T-21 [AC-17] [AC-52] Pass each document's text through `withoutSecrets`, writing U+FFFD for half a surrogate pair its cut may leave (`F/document_set.ts`)
- [x] T-22 [AC-49] Leave out, as `set-size`, documents from the end until the set's bytes are at most 16 MiB (`F/document_set.ts`)
- [x] T-23 [AC-20] Give no set where the run has no document and none was left out (`F/document_set.ts`)
- [x] T-24 [AC-18] Add `documentsPreview`, the lines a preview prints: each document with its size, each one left out with why in words (`F/document_set.ts`)

### U-5 Sending

Files: `packages/core/src/forward/send.ts`
Depends on: U-2, U-3, U-4

- [x] T-25 [AC-6] [AC-8] Give from `readinessOf` whether documents are on, beside the level (`F/send.ts`)
- [x] T-26 [AC-19] [AC-25] Post the run's set to `/api/documents` in `attemptSend`, with `proofHeaders` over its bytes, once the server took the record and only where documents are on (`F/send.ts`)
- [x] T-27 [AC-7] Make no request for documents on any path where the record was not taken, which holds every sending at the level `off` (`F/send.ts`)
- [x] T-28 [AC-50] Make no request where the set's digest, over the server, the checkout and the bytes, is that of `lastDocuments` (`F/send.ts`)
- [x] T-29 [AC-23] Make no set for a run this checkout holds only as a bundle (`F/send.ts`)
- [x] T-30 [AC-21] Give the attempt as waiting, saying that the record was taken and why the documents were not, where the server did not answer for the set or answered as `readRecordAnswer` has a record wait (`F/send.ts`)
- [x] T-31 [AC-22] Give the attempt as sent, with the server's answer as its refusal of the documents, where the server refused the set for good (`F/send.ts`)
- [x] T-32 [AC-24] Give the attempt the count the server answered where it kept the set (`F/send.ts`)

### U-6 The engine's face and the command line

Files: `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`, `apps/cli/src/commands/clubhouse.ts`
Depends on: U-5

- [x] T-33 [AC-1] [AC-9] [AC-18] [AC-10] Add `setForwardDocuments`, `forwardSetting`, `documentsPreview`, `runDocuments` and `readRunDocument` to `Engine` (`packages/core/src/engine/engine.ts`)
- [x] T-34 [AC-10] Export the types and limits the viewer and the command line read (`packages/core/src/index.ts`)
- [x] T-35 [AC-1] [AC-2] [AC-4] [AC-5] Add the command `clubhouse documents <on|off>`, a person's alone, which ends by telling them to run `lilcaddie trust` as `clubhouse level` does (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-36 [AC-51] Say in it that nothing is sent until a level is chosen, where documents are switched on at the level `off` (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-37 [AC-9] Say whether documents are on or off where `clubhouse documents` is run with no word, which anyone may (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-38 [AC-18] Take `--documents` in `clubhouse preview`, which prints the list instead of the record (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-39 [AC-24] Say in each line of `clubhouse sent` how many documents the server holds with the sending, or that they were refused with the server's answer (`apps/cli/src/commands/clubhouse.ts`)

### U-7 The local viewer reads the one rule

Files: `packages/viewer/src/documents.ts`
Depends on: U-6

- [x] T-40 [AC-10] [AC-11] [AC-12] Build `documentsView` and `readDocument` on `engine.runDocuments` and `engine.readRunDocument`, removing the viewer's own copy of the rule and its limits (`packages/viewer/src/documents.ts`)
- [x] T-86 [AC-10] List such a file in the local viewer no more than before (`packages/viewer/src/documents.ts`)

### U-8 The server's storage

Files: `apps/clubhouse-api/src/main/resources/db/migration/V9__run_documents.sql`
Depends on: none

- [x] T-41 [AC-26] [AC-27] [AC-36] Add the table `document_sets`, one row for a run that exists: when it was received, its bytes, what it names as left out (`apps/clubhouse-api/src/main/resources/db/migration/V9__run_documents.sql`)
- [x] T-42 [AC-36] [AC-38] Add the table `run_documents`, one row for a file of a set: its place in the list, its name, its text, its bytes (`apps/clubhouse-api/src/main/resources/db/migration/V9__run_documents.sql`)

### U-9 What records and documents share on the server

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutLock.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SignedBodies.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`
Depends on: none

- [x] T-43 [AC-28] [AC-34] Move `lockLinked` out of `RecordStore` to `JdbcClient.lockLinked`, unchanged, for both stores (`A/checkout/CheckoutLock.kt`)
- [x] T-44 [AC-30] [AC-28] Add `SignedBodies`, which reads the body a proven sender signed within a size, `RecordMemory` and the longest time of an upload, as `RecordRoutes.received` does now, and compares its length and digest (`A/record/SignedBodies.kt`)
- [x] T-45 [AC-30] Have `RecordRoutes` read a record through it, its answers staying as they are (`A/record/RecordRoutes.kt`)

### U-10 The form of a set, and its store

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/document/DocumentSet.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/document/DocumentStore.kt`
Depends on: U-8, U-9

- [x] T-46 [AC-31] Add `readDocumentSet`, which reads a body with `readCanonicalJson` as a set with exactly the fields agreed, and refuses any other with 400 (`A/document/DocumentSet.kt`)
- [x] T-47 [AC-31] Refuse with 400 a file's name that is empty, longer than 400 characters, absolute, holds `..` as a part, a backslash or a character `isUnseen` names, or comes twice (`A/document/DocumentSet.kt`)
- [x] T-48 [AC-30] Refuse with 413 more than 80 documents, a text of more than 512 KiB as UTF-8, or more than 1,000 names left out (`A/document/DocumentSet.kt`)
- [x] T-49 [AC-32] Refuse with 400 a text that holds a NUL character or half a surrogate pair, which the storage cannot hold (`A/document/DocumentSet.kt`)
- [x] T-50 [AC-26] [AC-27] Add `DocumentStore.keep`, which locks the checkout's row and, in one transaction, deletes the run's set and writes the new one (`A/document/DocumentStore.kt`)
- [x] T-51 [AC-28] Answer from `keep` that the checkout is not linked where `lockLinked` finds none (`A/document/DocumentStore.kt`)
- [x] T-52 [AC-29] Answer from `keep` that there is no such run where `runs` holds none of that id for the checkout (`A/document/DocumentStore.kt`)
- [x] T-53 [AC-33] [AC-34] Change `checkouts.stored_bytes` in `keep` by the new set's bytes less the old one's, in one statement that changes nothing where the result is past `RecordStore.quota` (`A/document/DocumentStore.kt`)
- [x] T-54 [AC-36] [AC-37] Add `DocumentStore.listOf`, a run's set: when it was received, each file with its bytes in the order sent, each name left out with why (`A/document/DocumentStore.kt`)
- [x] T-55 [AC-38] Add `DocumentStore.textOf`, the text of one file of a run, or none (`A/document/DocumentStore.kt`)

### U-11 The server's addresses

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/document/DocumentRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`
Depends on: U-10

- [x] T-56 [AC-26] [AC-28] Add `POST /api/documents`, which counts the request by its address, proves the sender with `SenderProof.prove` and answers an unproven one as a record's route does (`A/document/DocumentRoutes.kt`)
- [x] T-57 [AC-35] Count a proven sender by its checkout with a `SendLimit` of this route's own, and give it one of this route's own `UploadSlots` (`A/document/DocumentRoutes.kt`)
- [x] T-58 [AC-30] [AC-28] Read the set through `SignedBodies`, at most 16 MiB (`A/document/DocumentRoutes.kt`)
- [x] T-59 [AC-29] [AC-34] Answer what `DocumentStore.keep` answers: 200 with the count, 403, 409, or the quota's refusal as a record's route gives it (`A/document/DocumentRoutes.kt`)
- [x] T-60 [AC-36] [AC-37] [AC-41] [AC-42] Add `GET /api/checkouts/{checkout}/runs/{run}/documents` (`A/document/DocumentRoutes.kt`)
- [x] T-61 [AC-38] Add `GET /api/checkouts/{checkout}/runs/{run}/documents/text`, which takes the file's name as the parameter `file` (`A/document/DocumentRoutes.kt`)
- [x] T-62 [AC-39] Answer both with 404 where `CheckoutStore.find` gives the caller no such checkout, as for a run or a file that does not exist (`A/document/DocumentRoutes.kt`)
- [x] T-63 [AC-26] Add `/api/documents` to the addresses checkouts call without a session (`A/access/AccessRules.kt`)
- [x] T-64 [AC-40] [AC-41] Add the two addresses that read to those every signed-in role may `GET` (`A/access/AccessRules.kt`)

### U-12 The page's client, addresses and text

Files: `apps/clubhouse-web/src/api/clubhouse_api.ts`, `apps/clubhouse-web/src/routing/addresses.ts`, `apps/clubhouse-web/src/features/runs/run_parts.tsx`
Depends on: none

- [x] T-65 [AC-43] [AC-45] Add the shape of a run's documents and `documentsOf`, which asks for them (`W/api/clubhouse_api.ts`)
- [x] T-66 [AC-46] Add the shape of a document's text and `documentText`, which asks for it with the file's name as a parameter (`W/api/clubhouse_api.ts`)
- [x] T-67 [AC-43] [AC-47] Add the path of a document's page under its run, `documentPageOf`, its address with the file's name in the query, and `documentWantedIn`, which reads that name (`W/routing/addresses.ts`)
- [x] T-68 [AC-46] Let `WrittenText` show a whole file: in letters of one width, as wide as the page (`W/features/runs/run_parts.tsx`)

### U-13 The page's two new parts

Files: `apps/clubhouse-web/src/features/runs/run_documents.tsx`, `apps/clubhouse-web/src/features/runs/document_page.tsx`
Depends on: U-12

- [x] T-69 [AC-43] [AC-36] Add `RunDocuments`, a section headed "Documents" that lists each file's name as a link to its page, with its size, and when they were received (`W/features/runs/run_documents.tsx`)
- [x] T-70 [AC-44] Say in it that no documents were received for this run where the server holds no set (`W/features/runs/run_documents.tsx`)
- [x] T-71 [AC-45] List below what was left out, each with why in words (`W/features/runs/run_documents.tsx`)
- [x] T-72 [AC-46] Add `DocumentPage`: the file's name as its heading, its text through `WrittenText` (`W/features/runs/document_page.tsx`)
- [x] T-73 [AC-47] Show on it a link back to its run (`W/features/runs/document_page.tsx`)
- [x] T-74 [AC-48] Say in a `Problem`, with the link back, that the server holds no such document where it answers 404 (`W/features/runs/document_page.tsx`)

### U-14 Wiring the page

Files: `apps/clubhouse-web/src/app/pages.tsx`, `apps/clubhouse-web/src/features/runs/run_page.tsx`
Depends on: U-13

- [x] T-75 [AC-46] Add the document's page to the list of pages, in the area its run's page is in (`W/app/pages.tsx`)
- [x] T-76 [AC-43] Show `RunDocuments` on a run's page, after what people let through and before the phases (`W/features/runs/run_page.tsx`)

### U-15 Documents

Files: `packages/core/src/forward/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md`, `site/docs.html`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md`
Depends on: U-6, U-11, U-14

- [x] T-77 [AC-6] [AC-17] Say in the folder's README what a set is, that it is a choice apart from the level, and what is replaced in a document before it leaves (`F/README.md`)
- [x] T-78 [AC-1] [AC-18] Add `clubhouse documents` and `preview --documents` to the guide's list of commands (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-79 [AC-1] [AC-6] Say in the guide, where it tells what leaves the machine, that documents are a second choice, off by default, and what that sends (`docs/GUIDE.md`)
- [x] T-80 [AC-19] Say in the architecture how a set travels beside a record (`docs/ARCHITECTURE.md`)
- [x] T-81 [AC-17] Say in the threat model what remains open: a secret of no known shape in a document leaves with it, and a checkout chooses the words shown as a run's documents (`docs/THREAT_MODEL.md`)
- [x] T-82 [AC-1] Write the guide's page out again with `pnpm --filter @lilcaddie/viewer run docs:site`, never by hand (`site/docs.html`)
- [x] T-83 [AC-26] [AC-30] [AC-33] Add a section "Run documents" to the server's README: who sends them, who reads them, the limits, that they count against a checkout's store, and how an administrator removes them (`apps/clubhouse-api/README.md`)
- [x] T-84 [AC-43] [AC-46] Say in the page's README what a run's page and a document's page show (`apps/clubhouse-web/README.md`)
