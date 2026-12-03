# Monitor mode for hooks — investigation

## How it works today

A harness calls `lilcaddie hook <harness> <event>` with its payload on stdin
(`apps/cli/src/commands/hooks.ts`, the `hook` command). That calls
`handleHook` in `packages/harness/src/hooks.ts`, which opens the project
(`openProject`, with `requireTrust` from the command line) and, for the
`pre-tool` event, asks three questions in order and returns the first
refusal:

1. `secondWriter` — only where `session.project.oneWriter` is true: another
   session holds the checkout (`engine.claimCheckout`).
2. `reservedFile` — another agent reserved the file
   (`engine.reservedByOther`).
3. `preTool` — with an active run: `routeToObserve` (the shell line is a
   command a gate wants observed), then a write to a path under the
   project's invariants, then a write to a path the phase protects.

Each refusal is built by `denyTool(harness, reason)`, which returns the
harness's own refusal shape (`permissionDecision: 'deny'` for Claude Code and
Codex, `decision: 'deny'` for Gemini CLI and OpenCode). `adviseTool` in the
same file builds the shape that lets a call through with text added for the
agent (`additionalContext`); `preSearch` uses it.

**A refusal by the pre-tool hook is not recorded anywhere.** `handleHook`
returns the reply and writes nothing; the only `logActivity` call in it is in
the `catch`, for a hook that failed. The "Calls that were refused or failed"
section of the daily report (`packages/core/src/engine/report.ts`) is built
from activity rows with `ok: false`, which are failed tool and command calls,
not hook refusals.

The repository's settings are `.lilcaddie/config.json`, parsed by
`configSchema` in `packages/core/src/project/project.ts`: a strict object, so
an unknown key or value is rejected when the project is loaded. `oneWriter`
is the closest existing setting: `checkout: {oneWriter: boolean}`, default
false, copied onto `Project.oneWriter` and read by `handleHook`.

`config.json` is one of the definitions `lilcaddie trust` covers
(`packages/core/src/project/trust.test.ts` lists it). With trust required, a
changed `config.json` makes `openProject` throw; `handleHook` catches that,
records a failed `hook:pre-tool` activity and returns no output, so the call
goes through. The pre-tool hook does not itself refuse a write to
`.lilcaddie/config.json` unless the invariants or the phase's `protect` name
it.

`lilcaddie brief` (`apps/cli/src/commands/brief.ts`) prints `catchUp(engine)`
and two warnings of its own: harnesses without hooks, and several sessions in
one checkout. `lilcaddie doctor` (`apps/cli/src/commands/doctor.ts`) builds a
list of `Finding`s in `examine`. Both have a `--json` form through
`printJson` and `agentText` in `apps/cli/src/json.ts`, where every document's
kind is one of `JSON_KINDS`.

The activity record (`packages/core/src/activity/activity.ts`,
`recordActivity`) is one transaction: an `activity.recorded` ledger event and
a row in `activity`. It cuts `args` to 2,000 characters and `errorMessage` to
500, and removes secrets from both. `logActivity`
(`packages/core/src/project/log_activity.ts`) opens the store and calls it.

## Relevant code

- `packages/harness/src/hooks.ts` — `handleHook`, `preTool`, `secondWriter`, `reservedFile`, `routeToObserve`, `denyTool`, `adviseTool`: where a refusal is made, and the shape that advises instead.
- `packages/harness/src/hooks.test.ts`, `hooks_checkout.test.ts`, `hooks_files.test.ts` — how refusals are tested today: a temporary project, `handleHook` called with a payload, the reply compared.
- `packages/core/src/project/project.ts` — `configSchema`, `Project`, `loadProject`: where a setting is declared and carried.
- `packages/core/src/project/project.test.ts` — how a rejected setting is tested.
- `packages/core/src/activity/activity.ts` — `recordActivity`, `queryActivity`: an existing record with a ledger event and a projection.
- `packages/core/src/project/log_activity.ts` — `logActivity`: records from outside an engine.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS`, `appendEvent`, `queryEvents`.
- `packages/core/src/store/schema.ts` — the tables; `activity` has no column for a session, a phase or a tool.
- `packages/core/src/engine/report.ts` — `MAX_REPORT_HOURS` (672) and the check on an `hours` value that could be reused.
- `packages/core/src/engine/catch_up.ts` — `catchUp`: what a brief is built from, with its "since the last brief" instant.
- `apps/cli/src/commands/brief.ts`, `apps/cli/src/commands/doctor.ts` — where a person is told how the repository stands.
- `apps/cli/src/commands/checkout.ts` — the most similar command: a read command that explains a setting in `config.json` and lists what is held.
- `apps/cli/src/json.ts` — `JSON_KINDS`, `printJson`, `agentText`: the versioned document and the `untrusted` mark.
- `packages/shared/src` — `truncate`, `withoutSecrets`, `nowIso`, `oneLine`: already used for recorded text.
- `packages/viewer/src/docs/sections/*.ts`, `docs/GUIDE.md`, `site/docs.html` — the guide, which lists every command and setting; `site/docs.html` is generated.
- `packages/harness/fixtures/false-blocks/` — the corpus the idea names.

## Constraints

- (a) Source is grouped by the part of the product it serves: `packages/core/src/activity/activity.ts`, `packages/core/src/work/reservations.ts`.
- (b) A test sits beside the code it tests: `packages/harness/src/hooks.ts` and `packages/harness/src/hooks.test.ts`; `apps/cli/src/commands/brief.ts` is tested from `apps/cli/src/cli_brief.test.ts`.
- (c) Files are lower case with underscores, tests end `.test.ts`: `log_activity.ts`, `hooks_checkout.test.ts`.
- (d) Code used by more than one package lives in `packages/shared/src`; code used across `core` is exported from `packages/core/src/index.ts`.
- (e) `core` imports `shared` and never the reverse; `harness` imports `core` and `shared`; apps import packages and packages never import apps (`AGENTS.md`).
- Every state change is one transaction, a ledger event plus its projection, and `events` is never updated or deleted (`AGENTS.md`, rule 6). Changing the `events` table needs the owner's yes; adding a kind to `EVENT_KINDS` does not change the table (`packages/core/src/store/README.md`).
- A new table means a generated migration (`pnpm --filter @lilcaddie/core db:generate`).
- Outside data is parsed, never cast; one clock (`nowIso`); errors are `LilCaddieError` with a code and a hint (`AGENTS.md`).
- Hooks fail open: a hook that throws lets the call through and says so on stderr.
- A hook call is a process per tool call, so what it adds must be cheap: one more store write only when something would have been refused.
- The activity record cuts a failure's message to 500 characters and `args` to 2,000 in all, so it cannot hold a 2,000-character reason beside a tool, a session and a phase (AC-3, AC-18).

## Unknowns

- **The idea and the corpus disagree about what is recorded.** `packages/harness/fixtures/false-blocks/` holds cases of _gates_ failing wrongly (`doc-complete--…`, `tasks-done--…`), and `docs/ROADMAP.md` says "no gate has yet been recorded blocking someone's actual work". The pre-tool hook's refusals are a different thing: protected paths, reservations, a second writer, a command to observe. Would-be refusals from this feature are real cases of the guard, not cases in that corpus's form. Which the owner meant is not established; the spec's non-goals already leave converting them out.
- Whether Codex, Gemini CLI and OpenCode show `additionalContext` from a pre-tool hook to the model: `adviseTool` follows their documentation and has only run in Claude Code (`docs/ROADMAP.md`). Finding out needs each harness installed.
- AC-17 asks that an agent's change to the guard mode is refused in both modes. Today nothing in the hook refuses a write to `.lilcaddie/config.json`; the trust check notices it afterwards and the hook then does nothing. Whether a new refusal is wanted, or the trust check is the refusal, is a design choice for the architecture phase. A write made by a shell command is not seen by the hook at all (`docs/ROADMAP.md` §6 says the same of `oneWriter`).
- What `catchUp` records as "the last brief" was read from `brief.ts` only; `catch_up.ts` itself was not opened.
- `lilcaddie sandbox mcp` runs hooks through a server (`packages/harness/src/hook_server.ts`) that calls the same `handleHook`; it was not read beyond that call.
