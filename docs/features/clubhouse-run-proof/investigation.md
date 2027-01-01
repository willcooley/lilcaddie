# Fuller proof on the page of a run — investigation

Paths under `R/` are in `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/`, those under `RT/` in the same folder of `src/test`, and those under `W/` in `apps/clubhouse-web/src/app/`.

## How it works today

**What a record holds.** `bundleOf` (`packages/core/src/engine/bundle.ts`) takes the events whose run is this run, activity aside. `recordOfBundle` (`packages/core/src/forward/record.ts`) leaves them whole at `full`; at `results` it keeps of each payload what `KEPT_FIELDS` (`forward/kept_fields.ts`) names. Every event keeps `seq`, `kind`, `actor` and `createdAt` at both levels.

| Event                                      | Kept at `results`                                      | More at `full`                           |
| ------------------------------------------ | ------------------------------------------------------ | ---------------------------------------- |
| `approval.granted`                         | `phase`, `resumed`, `tree`, the signing key's id       | `note`, `by`                             |
| `waiver.recorded`                          | `id`, `gate`, `scope`, `agent`, `state`, key           | `reason`, `file`, `path`, `rule`, `text` |
| `waiver.confirmed`, `.refused`, `.revoked` | `id`, `gate`, `from`, `to`, key                        | nothing                                  |
| `invariant.break-glass`                    | `expiresAt`, `minutes`, key                            | `reason`, `by`, `paths`                  |
| `invariant.accepted`                       | `breakGlass`                                           | `files`, an object whose keys are paths  |
| `gates.evaluated`                          | of each result `gate`, `pass`, `evaluated`, `enforced` | `review`                                 |

**Which waivers are in it.** `recordWaiver` (`engine/waivers.ts`), an agent's, writes its event on the live run. `recordHumanWaiver`, a person's, writes it on no run, so it is in no record. `settleWaiver` writes on the run of the waiver. It lets a waiver go from awaiting to in force or refused, and from in force to revoked, so a waiver is settled at most twice.

**What a break-glass event tells.** `breakGlassFor` (`engine/invariants.ts`) writes no id into it. `invariant.accepted` names one by its row's number, which no other event holds, so the two cannot be matched from a record.

**Advisory checks.** A gate with the mode `observe` gives results with `enforced: false`. `blocks` and `gatesPass` (`packages/core/src/loop/gates.ts`) let a phase pass whatever such a result is. The `quick` and `pr-sync` flows have such gates.

**What the server makes of it.** `runPhases` (`R/RunView.kt`) goes over the events, reads `phase.entered` and `gates.evaluated`, and gives each phase its checks as name and passed. `RepeatCheck.checked` calls it, or gives no phase where the record can no longer be read. `RecordRoutes.open` puts the phases in `OpenedRun`, after `checkedFor` has judged whether the caller may see the checkout.

**What the page makes of it.** `RUN` (`W/clubhouse_api.ts`) parses the answer. `standingOf` (`W/run_parts.tsx`) calls a phase failed where any check failed. `RunPhases` there draws the bars with it, and `PhaseStop` in `W/run_page.tsx` the phases of the page. Nothing anywhere reads `enforced`, an approval, a waiver or a break-glass.

## Relevant code

- `R/RunView.kt` — `PhaseView`, `CheckView`, `runPhases`: where a check loses whether it is required.
- `R/RepeatCheck.kt` — `CheckedRun`, `checked`: hands on what was read of the record.
- `R/RecordRoutes.kt` — `OpenedRun`, `open`: the answer.
- `R/ReceivedRecord.kt` — `ReceivedRecord`, `ReceivedEvent`: read only. `createdAt` and `actor` are any text by form.
- `R/RecordCheck.kt` — uses `parseWrittenTime`, which reads a time as lilcaddie writes it.
- `clubhouse/json/` — `textIn`: a text field, or null where there is none or it is of another kind.
- `W/clubhouse_api.ts` — `RUN`: the schema of the answer.
- `W/run_parts.tsx` — `standingOf`, `RunPhases`; `WrittenText`, which sets a person's text apart as plain text.
- `W/run_page.tsx` — `Checks`, `PhaseStop`, `RunPage`.
- `W/page_parts.tsx` — `When`, `Identifier`. `packages/ui/src/layout.tsx` — `Section`, `ToneBadge`, `StandingMark`, `Notice`, `CountBadge`.
- `RT/RunViewTest.kt`, `RT/LookingTest.kt` — how phases are tested, the second through the route. `testing/MadeRecord.kt` makes a record from given events; its actor is always `cli:dev`.
- `W/run_page.test.ts`, `W/run_parts.test.tsx` — the page and the bars, against a stand-in server.
- `apps/clubhouse-web/README.md`, `apps/clubhouse-api/README.md` — say what the page shows.
- Searched for `act`, `approval`, `waiver` and `enforced` in both apps: nothing that shows or reads one.

## Constraints

- (a) The server groups files by the part they serve (`R/RunView.kt`, `ticket/TicketStore.kt`); the page keeps all in one folder (`W/run_page.tsx`, `W/board_page.tsx`).
- (b) A Kotlin test sits in the same package under `src/test` (`RT/RunViewTest.kt`), a page's test beside its code (`W/run_page.test.ts`).
- (c) Kotlin files are in PascalCase, tests ending in `Test`; the page's are in lower_snake_case with `.test.ts` or `.test.tsx` (`W/run_parts.test.tsx`).
- (d) What several server packages use lives in small packages of its own (`clubhouse/json/`, `clubhouse/time/`); what several pages use in `W/page_parts.tsx` and `W/run_parts.tsx`, and what both products use in `packages/ui`.
- (e) `record` imports `json`, `time`, `access`, `run` and `ticket`. The page imports `@lilcaddie/ui`, which imports no app.
- Payloads are no part of the record's format (`R/RunView.kt` says so and does so): a missing or odd field shows nothing and fails nothing.
- The page parses every answer (D1), reads no clock of its own (D9) and has no text that a person wrote drawn as anything but text.
- A bar on the Board asks for the same answer as the page, for at most 24 cards at a time, so what is added travels there too.
- The answer is made anew at each request from at most 32 MiB and 20,000 events.

## Unknowns

- How an approval looks in records of older lilcaddie versions. The fields are read one by one, so a missing one is left out.
- Whether anybody runs an older page against a newer server or the reverse for long. Both are allowed for in the specification.
