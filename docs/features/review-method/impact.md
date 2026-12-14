# The review method on the record — impact

## Files and modules touched

| File or module                                                                                      | New, changed or removed | What depends on it                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/core/src/store/schema.ts` (the `evidence` table, the list of methods)                     | changed                 | Every reader of evidence rows: `engine/records.ts`, `engine/observe.ts`, `engine/advance.ts`, `engine/run_artifacts.ts`, `engine/conformance.ts` |
| `packages/core/drizzle/0014_*.sql` and its snapshot and journal entry                               | new                     | `openStore` applies it to every store when it is next opened                                                                                     |
| `packages/core/src/engine/context.ts` (`evidenceInputSchema`)                                       | changed                 | `records.ts`, `engine.ts`, and `apps/mcp/src/server.ts`, which uses its shape as the `evidence_add` tool's input                                 |
| `packages/core/src/engine/records.ts` (`addEvidence`)                                               | changed                 | `Engine.addEvidence`; called by the MCP tool, `lilcaddie evidence add`, the demo command and some forty tests                                    |
| `packages/core/src/engine/` (a new file for the checks' residue)                                    | new                     | `records.ts`                                                                                                                                     |
| `packages/core/src/engine/advance.ts` (`gateContext().evidence`, `evidenceIsRecorded`)              | changed                 | Every gate that counts evidence, in every loop                                                                                                   |
| `packages/core/src/loop/gates.ts` (`EvidenceRecord`, `evidenceGate`)                                | changed                 | `evaluateGates`; `packages/core/src/project/gate_test.ts`, which builds `EvidenceRecord`s for a rehearsal                                        |
| `packages/core/src/loop/definition.ts` (the evidence gate's options)                                | changed                 | `parseLoop`, so every loop file; the loop schema written into a repository by `setup`                                                            |
| `packages/core/src/engine/run_artifacts.ts` (`runView`)                                             | changed                 | Every artifact template; reports rendered earlier are compared by hash with what the template gives now                                          |
| `apps/mcp/src/server.ts` (`evidence_add`)                                                           | changed                 | Agents in every harness                                                                                                                          |
| `apps/cli/src/commands/record.ts` (`lilcaddie evidence add`)                                        | changed                 | People and scripts at a terminal                                                                                                                 |
| `packages/harness/flows/{bug,feature,migration,security,tech-debt}/loops/*.json`                    | changed                 | Repositories that install those flows after this change                                                                                          |
| The review skills of those five flows                                                               | changed                 | Agents doing a code review                                                                                                                       |
| The report templates of those five flows                                                            | changed                 | The `feature-report` gate ("rendered and unedited") of runs that render after this change                                                        |
| `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/viewer/src/docs/sections/*.ts`, `site/docs.html` | changed                 | Readers of the guide                                                                                                                             |
| Tests beside each of the above                                                                      | new and changed         | `pnpm verify`                                                                                                                                    |

Not touched: the `events` table, the viewer's pages, this repository's own `.lilcaddie/`, and the ten flows with no code review.

## Behaviour that changes

- `evidence_add` and `lilcaddie evidence add` accept a method. Without one they behave as today, so nothing existing changes for a caller that does not state it; this is held by leaving every existing test of recording evidence as it is.
- A review record with a method gets a longer answer: the checks' residue, or a line saying nothing was set aside.
- In a repository that installs the five flows after this change, the code review phase fails until the review record states a method. A run already in progress is held to the loop file it started with: installing the flows again under it stops it for a person, as any change to its loop file does.
- A report rendered from the five flows' templates gains the method beside each review record and, for `author`, a sentence saying so. A report already rendered and committed for a finished run is not rendered again.
- An evidence gate's passing message gains a caveat when it passes on a record of method `author`.

## Risks

| Risk                                                                                             | Likelihood | Effect                                                        | How it will be caught                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The migration fails on, or loses rows of, an existing store                                      | low        | A store that will not open                                    | The migration only adds nullable columns; the existing migration tests open a store made by the earlier schema; this repository's own store is opened by the built server after the change |
| A row's method is changed in the database and a gate believes it                                 | low        | An `author` review counted as `separate`                      | `evidenceIsRecorded` holds the method to the event; a test edits the row and expects it not to count                                                                                       |
| The stricter gate blocks reviews in loops that do not expect it                                  | medium     | A phase that cannot pass                                      | The option is off unless a loop sets it; a test runs a loop without it; the gate's failing message says exactly what to record                                                             |
| A report template change makes an already rendered report of a live run fail its "unedited" gate | low        | A run stopped at its last phase                               | The gate compares with the hash recorded at rendering; a test renders with and without a method; installed templates change only on reinstall                                              |
| The answer to a review record grows without limit with many waivers                              | low        | A very long tool answer                                       | At most 50 entries are given, with the total; a test at 50 and at 51                                                                                                                       |
| Agents state `separate` when it was not                                                          | medium     | A weak review shown as a strong one                           | Not caught by this change, and said so in the specification, the guide and the tool's description                                                                                          |
| An older lilcaddie reads a loop file that sets the new option                                    | low        | The loop is refused with a definition error naming the option | By the existing strict schema; flows and engine ship together                                                                                                                              |

## Data and migrations

- The `evidence` table gains nullable columns for the method and for what was shown in answer (migration 0014, generated with `pnpm --filter @lilcaddie/core db:generate`). Existing rows keep null, which means "no method stated".
- The `evidence.added` event's payload gains the same fields when they are set. The `events` table is not changed, and no existing event is rewritten.
- The loop file schema gains one option on the evidence gate. No stored loop changes.

## Rollback

Revert the commit. A store that has run the migration keeps the added columns, and events keep the added fields. Whether an older build opens such a store without complaint was not tried; it is a check for the verification phase. A repository that installed the five flows with the new option must install the older flows again, or an older lilcaddie refuses those loop files, naming the option.
