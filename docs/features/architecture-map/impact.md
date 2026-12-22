# Architecture map — impact

Importer counts come from the code map at `bbfb77c`, tests included. New files
are named by their part of the product; the architecture phase fixes the names.

## Files and modules touched

| File or module                                                                                                                    | New, changed or removed | What depends on it                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A part of `packages/core/src/` for the map: parts, connections, advice, rules, proposals                                          | New                     | The viewer, the MCP server and the command line                                                                                                                  |
| `packages/core/src/store/schema.ts`                                                                                               | Changed                 | 90 files. A new table or a new decision source only adds to it                                                                                                   |
| `packages/core/drizzle/`                                                                                                          | New migration           | `openStore` (`store/store.ts`) runs it on every existing record when it is opened                                                                                |
| `packages/core/src/store/ledger.ts`                                                                                               | Changed                 | 65 files; `EVENT_KINDS` types every event. The `events` table itself is not changed                                                                              |
| `packages/core/src/engine/engine.ts`                                                                                              | Changed                 | 52 files; methods are added                                                                                                                                      |
| `packages/core/src/engine/records.ts`                                                                                             | Changed                 | `engine.ts` and `phone.ts`; every approval and rejection of a decision passes through `settleDecision`                                                           |
| `packages/core/src/engine/wording.ts`                                                                                             | Changed                 | `describe.ts`, `apps/cli/src/command.ts`; its test holds tool names to two words joined by one underscore                                                        |
| `packages/core/src/index.ts`                                                                                                      | Changed                 | 158 files; exports are added                                                                                                                                     |
| `packages/core/src/profile/app_context.ts`                                                                                        | Changed, perhaps        | 5 files; only if `packageOf` is shared instead of written again                                                                                                  |
| `packages/viewer/src/api.ts`                                                                                                      | Changed                 | 68 files; a path and a schema are added                                                                                                                          |
| `packages/viewer/src/server.ts`                                                                                                   | Changed                 | 13 files, mostly tests; a route is added behind the same key check                                                                                               |
| `packages/viewer/src/web/route.ts`                                                                                                | Changed                 | 12 files; `route.test.ts` walks every page in `PAGES`                                                                                                            |
| `packages/viewer/src/web/app.tsx`, `client.ts`                                                                                    | Changed                 | `main.tsx`; 10 files                                                                                                                                             |
| The page itself, in `packages/viewer/src/web/`                                                                                    | New                     | `app.tsx`                                                                                                                                                        |
| `apps/mcp/src/server.ts`                                                                                                          | Changed                 | 10 files; `server.test.ts` holds the exact list of tools                                                                                                         |
| `apps/cli/src/commands/map.ts`                                                                                                    | Changed                 | `cli.ts`                                                                                                                                                         |
| `packages/viewer/src/docs/sections/commands.ts`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `apps/mcp/README.md`, `site/index.html` | Changed                 | `apps/mcp/src/server.test.ts` requires all five to say how many tools there are (35 today), and three to list them; `site/docs.html` is generated from the first |
| `packages/viewer/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`                                                           | Changed, if agreed      | Only if the owner agrees to `@dagrejs/dagre`                                                                                                                     |

## Behaviour that changes

What exists keeps working as it does; the feature adds to it. Seen from outside:

- The dashboard's navigation gains one page.
- Agents see new tools, so the list each harness loads at the start of a
  session is longer.
- `lilcaddie` gains commands.
- Someone approving by id may meet a new kind of proposal: one about the map.
- The size of `app.js`, 1.58 MB today, grows.

## Risks

| Risk                                                                                                                                                                                                         | Likelihood                        | Effect                                                                  | How it will be caught                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1** An approved map proposal falls through to the end of `settleDecision`, which writes any decision it does not recognise into memory. An older lilcaddie opening the same record would do exactly that. | Medium                            | Draft text about the map is handed to every later session as a note     | A test in core approves each kind of proposal and checks that no memory was written; the older-version case is stated in the review               |
| **R2** An agent's draft shows on the page or in an agent's answer before a person approves it                                                                                                                | Medium                            | People and agents trust text nobody checked                             | Tests for AC-63 on the view and on the tool, and for AC-56 on approval from an agent's process                                                    |
| **R3** Text from an agent or a repository file carries markup or an instruction                                                                                                                              | Medium                            | Script in the dashboard, or an agent led astray                         | A viewer test with markup in every written field; the tool's answer labels written text as data; the security phase                               |
| **R4** Running the rule check runs the project's own commands in a checkout nobody trusted                                                                                                                   | Low                               | A stranger's code runs                                                  | Tests for AC-47 and AC-48 on an untrusted checkout, and for AC-49: opening the page starts no process                                             |
| **R5** "Met" is claimed for a rule whose tool checks only part of it                                                                                                                                         | High                              | False assurance, the opposite of what was asked for                     | A test that a rule no check names stays "not checked"; the page names the check behind each result; the review compares it with ENGINEERING.md §7 |
| **R6** Unresolved imports leave connections out, and the map calls a module untested or unused                                                                                                               | High in C#, Go and Rust; low here | Wrong advice                                                            | A fixture whose imports do not resolve: the page must say how many were not followed, and AC-30's advice must not appear there                    |
| **R7** Rules are read wrongly from another project's files, whose layout differs from this one's                                                                                                             | High                              | Rules missed, or prose shown as rules                                   | Fixtures in several layouts, one with no rules at all (AC-44) and one unreadable (AC-45)                                                          |
| **R8** The answer is slow or huge for 5,000 files                                                                                                                                                            | Medium                            | The dashboard stalls, since the engine reads on the server's one thread | A test that times a generated tree of 5,000 files (AC-60) and one that bounds the answer (AC-54)                                                  |
| **R9** A diagram of 40 parts cannot be read                                                                                                                                                                  | Medium                            | The main purpose fails                                                  | Screenshots of this repository's largest package at desktop and 360 px width in the verify phase                                                  |
| **R10** The migration fails on, or alters, an existing record                                                                                                                                                | Low                               | A person's record cannot be opened                                      | A core test opens a store made at migration 0016 holding runs, and compares them after                                                            |
| **R11** Depending on `@dagrejs/dagre`: a bad release, or upkeep stops                                                                                                                                        | Low                               | The layout breaks, or has to be replaced                                | It sits behind one function with its own tests; the lockfile, the release-age wait and Trivy cover releases                                       |
| **R12** The MCP tools grow past what agents choose well from                                                                                                                                                 | Low                               | Agents pick a wrong tool                                                | `server.test.ts` lists them; the architecture phase keeps the number of new tools small                                                           |

The ids R1 to R12 are this table's own. They are not the rules R1 to R5 of
`docs/ENGINEERING.md`.

## Data and migrations

- **A migration, one-way.** Results of rule checks have no place today (see the
  investigation), and approved explanations need one that is not a memory. Both
  mean at least one new table. It adds only: no existing column or row changes.
  Once a record has been opened by the new version, the table stays.
- **New rows in the ledger, one-way.** Events are never updated or deleted, so
  each proposal and each result recorded stays in the record.
- **Tools and commands, one-way once released.** Their names become something
  agents and scripts use.
- **The `events` table** is not changed. New kinds of event may be added to
  `EVENT_KINDS`.
- **Configuration.** None is planned.

## Rollback

Reverting the change removes the page, the tools and the commands. What it
leaves behind:

- The new table, which older code does not read.
- Events and decisions of kinds the older code does not know. A map proposal
  still waiting could then be approved by id and would become a memory (R1), so
  waiting proposals should be rejected before going back.

Nothing already in a record has to be restored. An older version opening a
record that a newer one migrated was reasoned about from `openStore`, not tried.
