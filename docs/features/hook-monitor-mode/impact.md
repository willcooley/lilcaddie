# Monitor mode for hooks — impact

## Files and modules touched

| File or module                                                              | New, changed or removed                                                                                                       | What depends on it                                                                                                                                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/project/project.ts`                                      | changed: a `guard.mode` setting in `configSchema`, carried on `Project`                                                       | every `loadProject` and `openProject` caller: the CLI, the MCP server, the hooks, the viewer; `definitionJsonSchema('config')`, which `lilcaddie schema` prints |
| `packages/core/src/project/project.test.ts`                                 | changed: the setting accepted, defaulted and rejected                                                                         | nothing                                                                                                                                                         |
| `packages/core/src/store/ledger.ts`                                         | changed: one kind added to `EVENT_KINDS`                                                                                      | `queryEvents` and `isEventKindFilter` accept the new kind; the `ledger_query` tool lists it in a hint                                                           |
| `packages/core/src/store/schema.ts`                                         | changed: one new table for would-be refusals                                                                                  | 40 files import it (code map, one hop); none reads the new table                                                                                                |
| `packages/core/drizzle/0010_*.sql` and `meta/`                              | new: the generated migration                                                                                                  | applied by `openStore` on every store opened after the upgrade                                                                                                  |
| `packages/core/src/guard/would_refuse.ts`                                   | new: records and lists would-be refusals                                                                                      | the engine                                                                                                                                                      |
| `packages/core/src/guard/would_refuse.test.ts`                              | new                                                                                                                           | nothing                                                                                                                                                         |
| `packages/core/src/guard/README.md`                                         | new: each folder of the engine has one                                                                                        | `docs/README.md` lists them                                                                                                                                     |
| `packages/core/src/engine/engine.ts`                                        | changed: two methods that call the new module                                                                                 | the hooks and the command line                                                                                                                                  |
| `packages/core/src/index.ts`                                                | changed: exports                                                                                                              | every package that imports `@lilcaddie/core`                                                                                                                    |
| `packages/harness/src/hooks.ts`                                             | changed: the three refusals return a reason; `handleHook` refuses or advises by mode; a write to the settings file is refused | `apps/cli/src/commands/hooks.ts`, `packages/harness/src/hook_server.ts`, eight test files                                                                       |
| `packages/harness/src/hooks_monitor.test.ts`                                | new                                                                                                                           | nothing                                                                                                                                                         |
| `apps/cli/src/commands/guard.ts`                                            | new: `lilcaddie guard`, the list                                                                                              | `apps/cli/src/cli.ts`                                                                                                                                           |
| `apps/cli/src/cli.ts`                                                       | changed: the command registered and grouped in the help                                                                       | the help text; `lilcaddie ask`                                                                                                                                  |
| `apps/cli/src/json.ts`                                                      | changed: a `guard` kind in `JSON_KINDS`                                                                                       | `lilcaddie schema` output for scripts, if it lists kinds                                                                                                        |
| `apps/cli/src/commands/brief.ts`                                            | changed: a line and a JSON field in monitor mode                                                                              | `apps/cli/src/cli_brief.test.ts`; scripts that read `lilcaddie brief --json`                                                                                    |
| `apps/cli/src/commands/doctor.ts`                                           | changed: one finding in monitor mode                                                                                          | `apps/cli/src/cli_doctor.test.ts`; `lilcaddie doctor --json`                                                                                                    |
| `apps/cli/src/cli_guard.test.ts`                                            | new                                                                                                                           | nothing                                                                                                                                                         |
| `apps/cli/src/cli_brief.test.ts`, `apps/cli/src/cli_doctor.test.ts`         | changed: the new line                                                                                                         | nothing                                                                                                                                                         |
| `apps/cli/src/commands/README.md`                                           | changed: the new command                                                                                                      | readers                                                                                                                                                         |
| `docs/GUIDE.md`, `packages/viewer/src/docs/sections/*.ts`, `site/docs.html` | changed: the setting and the command; `site/docs.html` is generated from the sections                                         | the web page and `lilcaddie ask`                                                                                                                                |
| `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`                                   | changed: what is built                                                                                                        | readers                                                                                                                                                         |

## Behaviour that changes

- With no `guard` setting, nothing a harness sees changes, with one
  exception: **a file-tool write to `.lilcaddie/config.json` is refused by
  the pre-tool hook** (AC-17), whatever the mode and whether or not a run is
  active. Today such a write goes through and the trust check then stops
  every later call until a person runs `lilcaddie trust`. An agent that was
  asked to edit the settings will now be told to leave it to a person.
- `lilcaddie brief --json` and `lilcaddie doctor --json` gain a field. A
  script that rejects unknown fields would fail; the documents are versioned
  and adding a field is how they have grown so far (`harnessesWithoutHooks`
  was added to `brief` the same way).
- The help lists one more command, `lilcaddie guard`.
- In monitor mode the pre-tool hook writes to the store when it would have
  refused. In enforce mode it writes nothing more than today.

## Risks

| Risk                                                                                    | Likelihood | Effect                                                      | How it will be caught                                                                                                                                                               |
| --------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monitor mode left on by accident, so nothing is held                                    | medium     | protected files and reservations are not enforced, silently | AC-13 and AC-14: `doctor` and `brief` say so every time; tests in `cli_doctor.test.ts` and `cli_brief.test.ts`                                                                      |
| The refactor of the three refusals changes a refusal's wording or shape in enforce mode | medium     | a harness stops honouring a refusal                         | the existing `hooks.test.ts`, `hooks_checkout.test.ts`, `hooks_files.test.ts` and `scenario_regressions.test.ts` must pass unchanged                                                |
| An agent switches itself to monitor mode                                                | low        | the guard is off without a person's say                     | AC-17 test in `hooks_monitor.test.ts`; the trust check still refuses after any change to the file. A shell command that writes the file is not seen by the hook: named in the guide |
| The refusal of writes to the settings file blocks a flow that edits them                | low        | a session is told to stop and ask                           | `flows.test.ts` and `scenario_regressions.test.ts`; review step: search the shipped skills for instructions to edit `config.json`                                                   |
| The migration fails on an existing store                                                | low        | lilcaddie does not open the record                          | the store's migration tests; a test that opens a store made before the migration                                                                                                    |
| A reason carries a secret into the record                                               | low        | a secret is kept in an append-only record                   | AC-20 test in `would_refuse.test.ts`, using `withoutSecrets` as the activity record does                                                                                            |
| The store write slows every refused call in monitor mode                                | low        | a tool call waits a few milliseconds more                   | it happens only when something would have been refused; no test, noted for review                                                                                                   |
| Codex, Gemini CLI and OpenCode do not show the advice to the model                      | medium     | the agent is not told (AC-2) though the record is kept      | cannot be caught here: no such harness is installed. Said in the guide and the roadmap as untried                                                                                   |

## Data and migrations

- **One new table** for would-be refusals, with a generated migration.
  One-way: once a store has been opened by the new version it carries the
  table, and an older lilcaddie has never been tested against a store with a
  table it does not know.
- **One new event kind** in the ledger. The `events` table itself is not
  changed. Events of the new kind stay in the append-only record for good.
- **One new setting**, `guard.mode`, in `.lilcaddie/config.json`. The file is
  covered by `lilcaddie trust`, so setting it means a person trusts the
  definitions again.

## Rollback

Set `guard.mode` back to `enforce`, or remove the setting: the guard refuses
from the next call (AC-16). To take the feature out, revert the code; the new
table and the events already written stay in each store, unread. They cannot
be removed from the ledger, which is never rewritten.
