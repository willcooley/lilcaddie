# One attention item when a run stops for a person — investigation

## How it works today

An agent records a decision with a question, what it chose, its options, its
reason, how reversible it is and how sure it is (`decisionInputSchema` in
`packages/core/src/engine/context.ts`; `options` is a list of strings with no
limit on their number, `chosen` any non-empty text). The row in `decisions`
(`packages/core/src/store/schema.ts`) keeps all of them, with `status`,
`note`, `resolved_by` and `resolved_at`. A decision the policy holds has the
status `pending-approval`.

A person resolves one with `lilcaddie approve <decision-id>` or
`lilcaddie reject <decision-id>` (`apps/cli/src/commands/approval.ts`), which
take `--note` and `--by` and call `engine.approveDecision` or
`rejectDecision`. Both go to `resolveDecision` in
`packages/core/src/engine/records.ts`: it refuses an agent (`assertHuman`),
an unknown id and a decision that is not pending, then calls
`settleDecision`, which emits `decision.approved` or `decision.rejected`
with the payload `{id, note, by}` through `emitHuman`, updates the row's
status, note and resolver, and, for an approved decision of the ordinary
kind, calls `rememberDecision`, which writes the memory
"question → chosen (reason)". `lilcaddie approve` with a run's id or none
calls `approveRun`, which settles every pending decision of the run as
approved and records the approval of the run.

`emitHuman` (`packages/core/src/engine/signing.ts`) signs
`signedMessage(kind, runId, payload, after)` where a signing key is found,
and refuses unsigned actions where the project enrolls approvers. The
payload is inside what is signed.

What a person is shown: `catchUp` in `packages/core/src/engine/catch_up.ts`
builds `needsYou`, a list of `{what, command}`. For a held decision, `what`
is one sentence with the question and what the agent would choose, and
`command` is `lilcaddie approve <id>`. The reason and the options are not
used. For an escalated run it is "The run of <loop> has stopped and is
waiting for you: <reason>", with `lilcaddie approve <run-id>`. The failing
gates are not used, though `engine.status()` returns them as `lastResults`.
`lilcaddie brief` (`apps/cli/src/commands/brief.ts`) prints each item as two
lines and, with `--json`, gives `what` marked as text an agent wrote, and
the command.

An agent's status (`describeStatus` in `packages/core/src/engine/describe.ts`)
lists held decisions under "Waiting on a human" as "id: question → chosen".

## Relevant code

- `packages/core/src/engine/records.ts` — `resolveDecision`, `settleDecision`, `rememberDecision`, `approveRun`: where an approval is recorded and what the agent later reads is made.
- `packages/core/src/engine/context.ts` — `HumanAction` (`note`, `by`), `decisionInputSchema`, `MAX_DECISION_MEMORY_CHARS`.
- `packages/core/src/engine/signing.ts` — `emitHuman`, `signedMessage`: the payload is signed whole.
- `packages/core/src/engine/catch_up.ts` — `catchUp`, `NeedsYou`: the item to enrich.
- `packages/core/src/engine/status.ts` — `lastResults`, `pendingDecisions` in the status view.
- `packages/core/src/loop/gates.ts` — `blocks`: which gate results hold a run.
- `packages/core/src/engine/engine.ts` — `approveDecision`, `rejectDecision`, `approveRun`, `decisions`.
- `packages/core/src/engine/catch_up.test.ts`, `packages/core/src/engine/engine_records.test.ts` — how these are tested: a real store, an engine per actor.
- `apps/cli/src/commands/approval.ts` — `approve`, `reject`, with `signs: true`.
- `apps/cli/src/commands/brief.ts` — the lines printed and the JSON form.
- `apps/cli/src/cli_brief.test.ts`, `apps/cli/src/cli.test.ts` — command-line tests of brief and approve.
- `apps/cli/src/json.ts` — `agentText`.
- `packages/shared/src` — `oneLine`, `truncate`, `LilCaddieError`.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`.

## Constraints

- (a) Source is grouped by the part of the product: `packages/core/src/engine/records.ts`, `apps/cli/src/commands/approval.ts`.
- (b) A test sits beside its code: `packages/core/src/engine/catch_up.test.ts`; command-line tests are `apps/cli/src/cli_brief.test.ts`.
- (c) Lower case with underscores, tests end `.test.ts`.
- (d) Shared code in `packages/shared/src`; `core` exports through `packages/core/src/index.ts`.
- (e) `core` imports `shared` only; apps import packages.
- An option's text, a question and a reason are an agent's words: outside data wherever they are shown. They are put on one line (`oneLine`), bounded, and marked untrusted in JSON.
- **An agent's words must not be placed inside a command a person is told to run.** A catch-up is read and its commands are copied into a shell; text chosen by an agent inside quotes there could run. Today's commands carry only ids.
- A person's action is one transaction: the signed event and the row together (rule D8). Changing the `events` table needs the owner's yes; adding a field to an event's payload does not change the table.
- `approve` is human-only and signed; nothing here may loosen either.
- A catch-up is "made to be read on a phone": few lines.

## Unknowns

- Whether a bundle made by this version, whose `decision.approved` carries one more field, is read by an older lilcaddie: `bundleSchema` takes any payload object, read in `packages/core/src/engine/bundle.ts` earlier today in another checkout, not re-read here.
- How the web viewer's Inbox builds its items: no file under `packages/viewer/src` mentions `needsYou` or `pendingDecisions`, so it does not use `catchUp`; it was not read further and is out of scope.
- `signedMessage` and `assertHuman` were read by their calls, not their bodies.
