# Clubhouse run documents — investigation

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `W/` for `apps/clubhouse-web/src/`, and `F/` for `packages/core/src/forward/`. Read on 31 December 2026 in this branch: notifications (0a511dc) joined with the page sorted into folders (dd1e75b).

## How it works today

**Which files are a run's documents.** Only the local viewer knows. `documentsView` (`packages/viewer/src/documents.ts:111`) lists the files named by the run's `artifact.rendered` events, then the text files under `docs/<area>/<slug>` for each area the run's loop names in a gate, where `<slug>` is the run's output `slug`. It refuses a recorded name that is absolute or climbs out with `..` (`recordedFile`), walks at most 3 folders deep and 500 entries, lists files by the pattern `TEXT`, and gives at most 80 (`MAX_DOCUMENTS`). `isInside` follows links, so a file whose real path is outside the checkout is not located. `readDocument` reads one, refusing more than 512 KiB (`MAX_DOCUMENT_BYTES`) or a NUL byte. Nothing in `packages/core` reads a document.

**What leaves the machine.** Only a run's record: `sealedText` (`F/send.ts`) builds it at the level chosen and seals it, and `attemptSend` posts it to `/api/records` with two headers that prove the sender (`proofHeaders`): a message of server, checkout, digest, length and time, and its signature. No file's contents are in a record at either level; at `full` an `artifact.rendered` event names a file.

**When it leaves.** A run that starts, moves to a phase, comes to wait or ends queues a row in `record_deliveries` (`queueRun`, `F/deliveries.ts`), unless one of that run waits that nobody has claimed (`queueUnlessWaiting`). After the commit the same process sends, within `LIVE_LIMIT_MS` (2 seconds) or, at a run's end, `SERVER_LIMIT_MS` (5 seconds). So a run of 17 phases sends its record about 20 times, and an agent waits for each.

**Sending and settling.** `sendWaiting` claims each waiting row, makes one attempt and settles it (`settleClaim`): `sent`, `refused` or still `waiting`, with the server's answer, the bytes and the count of attempts, and an event `record.sent`, `record.refused` or `record.deferred`. `readRecordAnswer` decides which: 429, 5xx and the codes `wrong-address` and `wrong-time` wait, any other refusal is for good. A record the server holds already is answered as kept (`RecordStore.isLatest`), so sending it again does no harm. `clubhouse sent` lists the rows. A run this checkout holds only as a bundle is sent from the bundle (`recordOf`); its files are not in this checkout.

**The choice.** `.lilcaddie/clubhouse.json` holds `level` and `server`, read by a strict schema (`F/setting.ts`), so a file with a field this lilcaddie does not know is refused, and nothing is sent until it is put right. `setLevel` is a person's alone, by `assertHuman`. The file is among those a person trusts: `clubhouse level` ends by telling the person to run `lilcaddie trust`, and `readinessOf` (`F/send.ts`) sends nothing while the definitions are untrusted or the level is `off`.

**What takes secrets out.** `withoutSecrets` (`packages/shared/src/env.ts:58`) replaces what has a known shape and the values of secret environment variables. It keeps the first 200,000 characters of a text and says how many it dropped (`MAX_SCANNED_CHARS`, `packages/shared/src/redact.ts`), and gives one fixed line where it fails.

**Receiving.** `RecordRoutes.receive` counts the request by its address, proves the sender (`SenderProof.prove`), counts it by checkout (`SendLimit`), gives it one of the checkout's upload slots, reads the body within a share of memory and a longest time (`RecordMemory.taking`, `readAtMost`), compares its length and digest with the signed ones, and checks the record. `RecordStore.keep` locks the checkout's row (`lockLinked`), counts the body against the checkout's quota in `checkouts.stored_bytes` (`countAgainstQuota`), and writes `runs` and `records`. The change to `stored_bytes` is a difference, not a sum over `records`, so bytes of another kind may be counted in it too. A refusal of a proven checkout is kept and shown on the checkout's page (`keptRefusal`).

**Reading a run.** `GET /api/checkouts/{checkout}/runs/{run}` answers `OpenedRun` where `CheckoutStore.find(checkout, caller.seenBy)` gives the checkout, and 404 otherwise. It checks the whole stored record again on the way. `AccessRules` lets every signed-in role `GET` the addresses in `READ`, and names every other address or denies it.

**The page.** `RunPage` (`W/features/runs/run_page.tsx`) asks for the run with `useAsked`, through `ClubhouseApi`, which checks every answer against a zod schema. React writes text into the page as text. `WrittenText` (`W/features/runs/run_parts.tsx`) shows text a checkout wrote, set apart. Addresses are built in `W/routing/addresses.ts` and pages listed in `W/app/pages.tsx`. The server gives the page's file for `/checkouts/**`, so a page under a run's address needs no new rule there.

## Relevant code

- `packages/viewer/src/documents.ts` — the one place that says which files are a run's documents, with its limits. Its tests, `documents.test.ts`, pass today (6).
- `packages/viewer/src/api.ts:250` — the shape the local viewer gives for them, `DOCUMENT_SOURCES` among it.
- `F/setting.ts` — the Clubhouse setting, its strict schema, `setLevel`, `changeFile`.
- `F/send.ts` — `readinessOf`, `proofHeaders`, `readRecordAnswer`, `attemptSend`, `sendWaiting`, `recordPreview`.
- `F/deliveries.ts` — `Attempt`, `settleClaim`, `sentRecords`, `SentRecord`.
- `F/link.ts` — `postToServer`, `problemOf`, `toldText`, `unreachedReason`, `unlikeServerReason`: to be called for the documents too.
- `packages/core/src/store/schema.ts:485` — `recordDeliveries`; read and written by `F/deliveries.ts` alone.
- `F/kept_fields.ts` — `record.sent` keeps nothing at `results`, and belongs to no run.
- `packages/shared/src/env.ts`, `packages/shared/src/redact.ts` — `withoutSecrets`.
- `apps/cli/src/commands/clubhouse.ts` — `clubhouse level`, `preview`, `sent`. `shownBytes` (`@lilcaddie/harness`) writes a size.
- `A/record/RecordRoutes.kt`, `RecordStore.kt`, `SenderProof.kt`, `SendLimit.kt`, `UploadSlots.kt`, `RecordMemory.kt`, `UploadTimeout.kt` — receiving a record.
- `A/json/CanonicalJson.kt` — `readCanonicalJson`; `A/http/Names.kt` — `isUnseen`, `charactersOf`.
- `A/access/AccessRules.kt` — `CALLED_BY_CHECKOUTS`, `READ`.
- `apps/clubhouse-api/src/main/resources/db/migration/` — `V8__waits_to_tell.sql` is the last.
- `W/api/clubhouse_api.ts`, `W/routing/addresses.ts`, `W/app/pages.tsx`, `W/features/runs/run_page.tsx`, `W/features/runs/run_parts.tsx` — the page.
- `docs/GUIDE.md`, `docs/ARCHITECTURE.md` §2b, `docs/THREAT_MODEL.md`, `packages/viewer/src/docs/sections/commands.ts`, `F/README.md`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md` — say what leaves a machine and what the pages show.

## Constraints

- **Arrangement.** Source is grouped by the part of the product it serves: `packages/core/src/forward/`, `A/ticket/`, `W/features/runs/`. A test sits beside its code in TypeScript (`F/setting.test.ts`) and in the same package under `src/test` in Kotlin (`record/QuotaTest.kt`). TypeScript files are lower snake case (`run_parts.tsx`), Kotlin files upper camel case (`RecordStore.kt`). What several folders share lives in `packages/shared`, in `A/http` and `A/json`, and in `W/components` and `W/hooks`.
- **a.** The setting's schema is strict. A repository whose file gains a field is refused by an older lilcaddie, which then sends nothing and says why. This is how the level already behaves across versions.
- **b.** `packages/core` may not import `packages/viewer`, and `forward` may import `engine` but not `project` (`F/imports.test.ts`). The rule for which files are a run's documents has to move down into core, and the viewer has to read it from there, so that there is one rule (R1).
- **c.** `checkRecord` in core and the server's check must answer alike, and a record's bytes are what its seal and its mark cover. Documents cannot ride in the record without changing both.
- **d.** Every address a checkout calls is proven, limited by address and by checkout, and read within memory and time limits. A new address for documents needs the same, or it is the cheapest way to fill the server.
- **e.** A checkout's quota is one number, `stored_bytes`, changed under the lock of the checkout's row.
- **f.** PostgreSQL's `text` takes neither NUL nor half a surrogate pair. `withoutSecrets` cuts by UTF-16 unit, so it can leave half a pair at the end.
- **g.** An applied Flyway migration is not edited. This one is `V9`. `PackageImportsTest` holds which folder of the server may use which; `W/structure.test.ts` does the same for the page.
- **h.** `record_deliveries` is a table of lilcaddie's own state. Changing it is a generated Drizzle migration, `0018`; it is not the `events` table.
- **i.** Sending happens inside one limit of time for all that waits, 2 seconds while a run goes on. The same documents sent with every phase would cost the agent that time again and again.

Where a document and the code disagree: none was found on the points above.

## Unknowns

- How long a set takes to read, clean of secrets and send. To be measured on the built program with this run's own documents and with the largest set.
- Whether `RecordMemory`'s share, sized for a record's marks of JSON, suits a set. A set has few marks a byte, and `taking` asks for 6 bytes a byte plus its marks, which is more than it needs; so it is safe, and refuses nothing under 16 MiB that a 32 MiB record passes.
