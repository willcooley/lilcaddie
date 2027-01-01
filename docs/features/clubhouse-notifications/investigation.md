# Notifications from Clubhouse — investigation

`S/` is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `T/` is the same under `src/test`, `W/` is `apps/clubhouse-web/src/app/`.

## How it works today

**A record arrives.** `RecordRoutes.receive` (`S/record/RecordRoutes.kt`) proves the sender, reads the body and calls `checkRecord` (`S/record/RecordCheck.kt`), then `RecordStore.keep` (`S/record/RecordStore.kt`). `keep` is one transaction of at most 10 seconds (`STORAGE_SECONDS`, `S/time/Clock.kt`): it locks the checkout's row, returns at once for a record it holds already, refuses one that does not continue the one held, and writes `runs` and `records`. The first record of a run also puts the run on the ticket its start names, through `TicketStore.addNamed`. lilcaddie sends a record whenever its run changes.

**A run that waits.** `checkRecord` refuses a record whose last event that sets a state does not give the state the record says (`STATE_GIVEN`), so a record of a run in the state `escalated` (`ESCALATED`, `S/run/RunWords.kt`) always holds a `run.escalated` event, and the last such event begins the wait. The event is in a record at both levels; at `results` its payload is empty (`packages/core/src/forward/kept_fields.ts`). `RecordStore.keep` knows how many events the record held before had (`eventsHeld`), so which events are new. The phase is in the payload of `phase.entered` at both levels; `runPhases` (`S/record/RunView.kt`) and `runActs` (`S/record/RunActs.kt`) read it so.

**Telling anybody.** Nobody is told. The page's "Needs you" (`W/needs_you_page.tsx`) lists the waiting runs of tickets for whoever has it open. Searched for `notif`, `webhook`, `@Scheduled`, `Executor` and `HttpClient` in `S/`: there is no notice and no work of the server's own; the one outgoing call is to the identity provider, in `S/access/CompanySignIn.kt`, by the JDK's `HttpClient` with a limit of 5 seconds.

**Settings.** Each is a line in `src/main/resources/application.yaml` that takes an environment variable. `setting` and `settingOrNull` (`S/settings/Settings.kt`) refuse a wrong value and show it as written. `secretOrNull` reads a secret and shows nothing of it. `compose.yaml` passes each variable on by name.

## Relevant code

To change:

- `S/record/RecordStore.kt` — `keep`: where a new wait is known, in the transaction that keeps the record.
- `src/main/resources/application.yaml`, `apps/clubhouse-api/compose.yaml` — the new setting.
- `src/main/resources/db/migration/` — `V1` to `V7`; a new table needs `V8`.
- `T/record/RepeatCheckInHeap.kt` — makes a `RecordStore` by its constructor.
- `T/PackageImportsTest.kt`, `T/install/SchemaTest.kt`, `T/install/EmptySettingsTest.kt` — hold which folder imports which, what a migration adds, and settings given empty.
- `apps/clubhouse-api/README.md`, `docs/GUIDE.md` (the status table and "Sending records to a Clubhouse server"), `docs/ARCHITECTURE.md` (2b), `docs/THREAT_MODEL.md` — what they say the server does.

To add: a folder of the server's own for the waits it tells, and its tests.

To call as it is:

- `secretOrNull`, `variableOf` in `S/settings/Settings.kt`; `ServerAddress` in `S/checkout/CheckoutRoutes.kt`, or `serverAddressText` in `S/http/ServerAddressText.kt`.
- `now`, `stored`, `instantIn`, `STORAGE_SECONDS` in `S/time/Clock.kt`; `keyOf` in `S/ticket/TicketKey.kt`; `ESCALATED` in `S/run/RunWords.kt`; `textIn` in `S/json/`; `PHASE_ENTERED` in `S/record/RunView.kt`.
- In tests: `ServerTest`, `madeRecord`, `seal`, `TestClock`, and `StandInProvider` as the example of a server of the tests' own on a port of this machine.

The most similar feature is a run put on the ticket it names (`addToNamedTicket` in `S/record/RecordStore.kt`, tested in `T/ticket/RunsNamingTicketsTest.kt`): something else that happens in the transaction of the first record. For the outgoing call it is `S/access/CompanySignIn.kt`, tested against `StandInProvider`.

## Constraints

- (a) Files are grouped by the part of the product they serve: `S/ticket/TicketStore.kt`, `S/record/RecordStore.kt`.
- (b) A test mirrors the package of its code under `src/test`: `T/ticket/TicketsTest.kt`, `T/record/ReceivingTest.kt`.
- (c) Kotlin files are named by what they hold, in PascalCase: `SendLimit.kt`, `ForwardedAddress.kt`.
- (d) What several folders use sits in `S/http/`, `S/json/`, `S/time/`, `S/settings/` and, for runs, `S/run/`.
- (e) `record` imports `access`, `ticket`, `run` and `project`, and nothing of `install`; `run`, `time`, `http` and `settings` import nothing of `record` (`T/PackageImportsTest.kt`).
- The storage of a server that runs is changed by the step `clubhouse.migrate=true` alone, which starts the same application and then ends it. Work of the server's own must not begin there.
- `ServerTest` empties every table before each test and moves a clock of its own, so the tests can pass hours.
- The settings are read before the server takes its first request, and a wrong one stops the start.
- No new dependency without asking the owner (`AGENTS.md`).

Where a document and the code disagree: none found for this area.

## Unknowns

- Whether each chat takes the message as its documents say. No account of any chat is used here; the tests post to a stand-in.
- How many runs come to wait at the same moment in real use. One message a second or slower is assumed to be enough.
