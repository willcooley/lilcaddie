# Fuller proof on the page of a run — architecture

## Approach

The server reads the acts out of the record it holds, at each request, as it reads the phases, and adds them to the answer for one run. It also says of each check whether it is required. The page shows the acts in a part of their own above the phases, and judges a phase by its required checks. Nothing is stored and nothing new is asked for.

## Components

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt` — reads the acts of a record. New.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt` — a check says whether it is required. Changed.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt` — `CheckedRun` holds the acts. Changed.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt` — `OpenedRun` holds the acts. Changed: every field it gave stays.
- `apps/clubhouse-web/src/app/clubhouse_api.ts` — the schema of the answer. Changed.
- `apps/clubhouse-web/src/app/run_parts.tsx` — `standingOf` goes by required checks. Changed: it takes the same phases and gives the same three words.
- `apps/clubhouse-web/src/app/run_acts.tsx` — the part of the page that shows the acts. New.
- `apps/clubhouse-web/src/app/run_page.tsx` — shows that part, and marks and counts advisory checks. Changed.
- `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md` — say so. Changed.

What the answer for one run gains, where `null` always means "the record does not tell":

| Field                        | Holds                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `phases[].checks[].required` | false only where the record says `enforced: false`                               |
| `acts`                       | `null` where the record cannot be read, else `total` and `latest`                |
| `acts.total`                 | how many acts the record holds                                                   |
| `acts.latest[]`              | at most 200, in the record's order                                               |
| `….kind`                     | `approval`, `waiver`, `break-glass` or `change-let-through`                      |
| `….at`, `….by`               | when, and the name the record gives: `by` of the payload, else the event's actor |
| `….phase`                    | the phase approved, or the one the run was in                                    |
| `….check`                    | the check a waiver was for                                                       |
| `….standing`                 | of a waiver: `waiting`, `confirmed`, `refused` or `revoked`                      |
| `….settled[]`                | of a waiver: `standing`, `at`, `by`; at most one of each standing                |
| `….until`                    | the time until which a break-glass held                                          |
| `….texts[]`                  | `of` (`note`, `reason`, `rule`, `file`, `text` or `path`), `text`, `cut`         |
| `….paths`                    | `first`, at most 20, and `total`                                                 |

## File placement

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt` — used by: `record` only. Kind: source. Role: reads a view out of a record. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`, beside it.
- `apps/clubhouse-web/src/app/run_acts.tsx` — used by: `run_page.tsx` only. Kind: source. Role: a part of one page. Copies: `apps/clubhouse-web/src/app/ticket_runs.tsx`, beside it.

## Data flow

1. The page asks `GET /api/checkouts/{checkout}/runs/{run}`. `checkedFor` judges whether this caller may see the checkout, before anything is read, and answers 404 where not.
2. `RepeatCheck` loads the stored record: at most 32 MiB, within the memory `RecordMemory` hands out.
3. `readRecord` checks its form: at most 20,000 events. A record that fails it gives no phases and `acts: null`.
4. `runActs` goes over the events once. Each field of a payload is read by `textIn` or as another given kind, and is `null` where it is not that. A time is taken only where `parseWrittenTime` reads it.
5. A waiver is found again by its id when a later event settles it. An event that settles an id not seen changes nothing. Of a waiver settled the same way twice the later is kept, so it holds three at most.
6. The last 200 acts are kept, each text to 2,000 characters, each list of paths to 20, each name and path to 300 characters with an ellipsis where it was longer. A cut never splits a character in two.
7. The page parses the answer against its schema, and draws every text as text.
8. The page finds how a phase stands from its required checks, by `standingOf`, for the page and the bars.

Nothing is written, so no two callers can disturb each other.

## Decisions

- **D-1** Use OPT-1, an ordered list made with the kit. Why: a run has a handful of acts, and the page's phases are such a list already. Reversible: yes.
- **D-2** The acts travel in the answer for one run, not in a request of their own. Why: the record is loaded and read for that answer anyway, up to 32 MiB of it. The bars get them too, which costs little for a handful of acts. Reversible: yes, the page and the server ship together.
- **D-3** The server says `required` of each check, and the page alone decides how a phase stands. Why: the page decides it today, in one function that the bars share. Reversible: yes.
- **D-4** A check is advisory only where the record says `enforced: false`. Why: taking a real failure for advice is the worse mistake. Reversible: yes.
- **D-5** The page always says that standing waivers are not in a run's record. Why: without it a run that used one looks like a run that used none. Reversible: yes.
- **D-6** The name shown is the one in the record, unchanged, such as `cli:dev`. Why: Clubhouse cannot match it to a person, and a name made prettier claims more than is known. Reversible: yes.

## Alternatives rejected

- OPT-2, `react-chrono`: rejected because it brings a look, controls and four packages of its own for a list of a few entries.
