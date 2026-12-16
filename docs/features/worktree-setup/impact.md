# A new worktree is ready to work in — impact

## Files and modules touched

| File or module                                                                                     | New, changed or removed                                                                                     | What depends on it                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/core/src/project/project.ts` (`configSchema`, `loadProject`, `Project`)                  | changed: a new optional section                                                                             | every caller of `loadProject` (engine, CLI, MCP, viewer, landing, beside); `definitionJsonSchema('config')` and the `config.schema.json` that `apps/cli/src/commands/project.ts` and setup write |
| a new module for preparing a checkout, in `packages/core/src/project/`                             | new                                                                                                         | `startWork`, `startRunBeside`, `landBranches`                                                                                                                                                    |
| `packages/core/src/project/would_run.ts` (`whatWouldRun`)                                          | changed: lists preparation commands                                                                         | `apps/cli/src/commands/approval.ts` (the `trust` command's listing) and `packages/viewer/src/act.ts` (the viewer's trust panel shows the same lines)                                             |
| `packages/core/src/engine/engine.ts` (`startWork`)                                                 | changed: prepares after `addWorktree`, checks trust when there is something to run                          | `apps/cli/src/commands/work.ts` (`work start`); `packages/core/src/work/work.test.ts`                                                                                                            |
| `packages/core/src/project/beside.ts` (`startRunBeside`)                                           | changed: prepares after copying definitions; must not remove a checkout whose preparation failed            | `lilcaddie start --worktree` (`apps/cli/src/commands/run.ts`), MCP `loop_start` with `worktree` (`apps/mcp/src/server.ts`); `beside.test.ts`, `beside_cleanup.test.ts`                           |
| `packages/core/src/project/landing.ts` (`landBranches`, `LandingOptions`)                          | changed: uses the stated commands when `prepare` is absent                                                  | `apps/cli/src/commands/land.ts`; `landing.test.ts`                                                                                                                                               |
| `packages/core/src/loop/gates.ts` (`execCommandHere`)                                              | used, not changed                                                                                           | gates, runner, drive, replay, landing, harness trial                                                                                                                                             |
| `packages/core/src/orchestrator/worktree.ts`                                                       | used (`gitHere` for asking git which files are ignored); possibly changed if a git question must be allowed | code map, landing, beside, work, the note-drift check                                                                                                                                            |
| `packages/core/src/store/ledger.ts` (`EVENT_KINDS`)                                                | possibly changed: a new kind, or none if an existing kind carries the record                                | every reader of events: viewer timeline, `ledger_query`, bundles, `conformance`, report                                                                                                          |
| `packages/core/src/engine/status.ts`, `context.ts`, `describe.ts`                                  | changed: a "not ready" state in the status view and its text                                                | `loop_status` (MCP), the harness hooks' status text (`packages/harness/src/hooks.ts`), `apps/cli/src/command.ts`, and about ten tests that call `describeStatus`                                 |
| `apps/cli/src/commands/work.ts`, `run.ts`, `land.ts`                                               | changed: print each command's time, files not copied, the last 20 lines on failure                          | people at a terminal; CLI tests                                                                                                                                                                  |
| `docs/GUIDE.md`, `site/index.html` (if it names worktree commands), the generated `site/docs.html` | changed                                                                                                     | readers; `site/index.html` must stay true to the guide                                                                                                                                           |

Does not touch: the `events` table's columns, the code map, gates and their
scripts, the sandbox's runner, harness hook adapters' logic, the viewer's
pages (other than the extra lines it already prints from `whatWouldRun`).

## Behaviour that changes

- A repository with no preparation statement: nothing existing changes.
  `configSchema` sections default when absent, and both worktree paths
  then run exactly as now (AC-10, AC-11); held by the existing
  `work.test.ts`, `beside.test.ts` and `landing.test.ts` staying green.
- A repository with one: `work start` and `start --worktree` take longer
  and print more; `loop_start` with `worktree` (an agent's call) runs the
  trusted commands too; `land` without `--prepare` runs them.
- `work start` today checks no trust (investigation). With a statement it
  must, so a person who never ran `trust` gets a refusal they did not get
  before. Without a statement it stays as it is.
- The `trust` listing, in the terminal and in the viewer's trust panel,
  gains lines for preparation commands. This is text on a screen in the
  viewer, though no layout changes; the spec set `has_ui` to false and
  this phase cannot change it, so the verification phase should look at
  the panel once.
- A beside run whose preparation fails now leaves its checkout and branch
  behind on purpose, where today any failure after `addWorktree` removes
  them.

Disagreement found, code against message: `apps/cli/src/commands/work.ts:211`
tells the person a work checkout's loops and gates are those agreed to
here, but `startWork` copies no definitions, and in a repository that
ignores `.lilcaddie/` (this one) the checkout has none. Not decided here.

## Risks

| Risk                                                                                                                                         | Likelihood     | Effect                                                             | How it will be caught                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A preparation command runs without a person having agreed to it (e.g. an agent edits `config.json`, then calls `loop_start` with `worktree`) | medium         | arbitrary commands on the person's machine                         | the trust digest already covers `config.json`; a test that changes the statement and expects `E_UNTRUSTED` with no checkout left (AC-2, AC-3, AC-39) for each of the three paths |
| `work start` runs commands with no trust check, as it checks none today                                                                      | high if missed | same as above                                                      | a test in `work.test.ts` for an untrusted repository with a statement                                                                                                            |
| Command output or a copied file's contents reach the ledger (tokens in install logs, `.env` values)                                          | medium         | secret written down (R-40)                                         | tests that read every event after a preparation and find no output text and no file contents (AC-33, AC-34); security phase review                                               |
| A copy path escapes the repository (`..`, absolute, a link) and copies something else in                                                     | low            | files outside the repository copied into a checkout an agent reads | validation tests (AC-8) and copy tests with a link and a folder (AC-22)                                                                                                          |
| A long install hangs `work start` or an MCP call                                                                                             | medium         | a session waits up to the limit                                    | the time limit (AC-29, AC-30) with a test using a short limit and a sleeping command; the MCP call's own timeout is an unknown to check in architecture                          |
| The beside clean-up path removes a checkout whose preparation failed                                                                         | medium         | the person loses what they need to diagnose (AC-26)                | a test in `beside_cleanup.test.ts`: failing preparation leaves folder and branch                                                                                                 |
| A new event kind shows as raw text in the viewer, or breaks bundle/conformance readers                                                       | medium         | an unreadable timeline line, or a failed `conformance`             | architecture chooses between a new kind and an existing one; viewer and conformance tests run in `pnpm verify`                                                                   |
| "Not ready" cannot be read in a work checkout, which may have no lilcaddie record (the disagreement above)                                   | high           | AC-31/AC-32 unmet for work                                         | architecture decides where the record lives; a test per path                                                                                                                     |
| Windows: commands run through `shell: true` behave differently (cmd vs sh), `taskkill` on timeout                                            | medium         | preparation fails or is not stopped on Windows                     | tests run on this Windows machine; `execCommandHere` is already used for gates on both                                                                                           |
| Lines added to `whatWouldRun` change the viewer's trust panel or CLI snapshot tests                                                          | low            | test failures                                                      | `pnpm verify`                                                                                                                                                                    |

No new dependency is recommended by the research (OPT-1 and OPT-2 need none).

## Data and migrations

- Configuration: an optional new section in `.lilcaddie/config.json` and
  its JSON Schema. Absent means today's behaviour, so existing files stay
  valid. Adding it changes the trust digest of any repository that adds it,
  which is intended.
- Stored data: preparation records in the ledger. If a new event kind is
  added to `EVENT_KINDS`, that is a code list, not a change to the `events`
  table; no SQL migration. Older records have no preparation events and read
  as "nothing recorded".
- If `.worktreeinclude` (research OPT-2) is adopted, a file outside
  `.lilcaddie/` is read; that is a decision for architecture and the person.

## Rollback

Revert the change. A repository that added the section would then fail to
load (`configSchema` is strict) until the section is removed, so the
rollback note must say to remove it. Events already written stay in the
ledger, which is append-only; a reverted build ignores a kind it no longer
knows only if readers tolerate unknown kinds, to be confirmed in
architecture. Nothing here deletes data; no step is one-way except events
already appended, which is how every event is.
