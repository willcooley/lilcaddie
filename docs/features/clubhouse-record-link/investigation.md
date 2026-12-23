# Clubhouse: a checkout's record reaches the organisation's server — investigation

Read at commit `688f77c`, with the uncommitted work of the security run
`r_mxntywz0f4e7b1` (worktree `looprig.clubhouse-security`) read beside it and
marked **[unlanded]**. Nothing in this repository serves Clubhouse yet:
searches for `clubhouse` and for `forward` in `apps` and `packages` found no
such code.

## How it works today

**A record leaves a checkout only by hand.** `lilcaddie bundle export <run-id>`
(`apps/cli/src/commands/bundle.ts`) calls `exportBundle`
(`packages/core/src/engine/bundle.ts`), which takes every event of one run
except `activity.recorded`, up to 20,000, with the run's row and the ledger's
head, and writes a JSON file under `.lilcaddie/bundles/`. There is one fixed
amount: everything. There is no level.

**An event's hash covers all its content.** `eventHash`
(`packages/core/src/store/ledger.ts`) is SHA-256 over the previous event's
hash, a line feed, and `canonicalJson` of the event's number, run, kind, actor,
payload and time. With any part of the payload held back it cannot be
recomputed.

**The chain runs over the whole ledger, not one run.** A bundle leaves out
activity and events of other runs, so its numbers have breaks. In four real
records there were 79 breaks in 169 events, 11 in 56, 33 in 148 and 4 in 13.
`verifyBundle` compares `prevHash` with the event before only where the numbers
are adjacent, so **an event removed beside a break is not noticed**. The
**[unlanded]** version adds two things: a seal over the whole bundle, and a
digest of the run's earlier events inside each action of a person.

**Canonical JSON follows JavaScript.** `canonicalJson`
(`packages/shared/src/hash.ts`) sorts keys, then `JSON.stringify` writes them.
Run on chosen values it showed: keys that are whole numbers come first in
number order (`9`, `10`, `a`, `b`) whatever the sort said; `1.0` becomes `1`,
`1e21` becomes `1e+21`, `-0` becomes `0`, a 20-digit number loses its last
digits; a lone surrogate is written as an escape, U+2028 is not. Another
language has to do exactly this to reach the same hash.

**A checkout has a key of its own only in the unlanded work.** `origin.ts`
**[unlanded]** makes an Ed25519 key in the checkout's state folder, seals a
bundle with it, and keeps the checkouts a project knows in
`.lilcaddie/origins.json`. The signed message names what it seals, and the id
in the seal is derived from the key.

**Something is already sent after a run moves.** `advance`
(`packages/core/src/engine/advance.ts`) commits the move, then calls
`ctx.notify` and turns a failure into a warning beside the outcome, never an
error. `notify` (`packages/core/src/project/notify.ts`) posts one line with a
3-second limit, refuses redirects, and accepts only `https`, or `http` to this
machine. It is wired in by `openProject` (`packages/core/src/project/project.ts`)
only where the caller asks for trust. What cannot be sent is lost, except
during quiet hours, when the kind alone is held in a file. `abort`, a person's
command in `runs.ts`, ends a run without passing through `advance`.

**A command that is a person's** carries `humanOnly: true`
(`apps/cli/src/command.ts`), and the operation calls `assertHuman`
(`packages/core/src/engine/context.ts`), which refuses inside an agent's
process with `E_HUMAN_ONLY`.

**What real payloads hold.** Largest by far are `phase.entered` (file paths
with their hashes, up to 27,797 characters in one event) and
`artifact.rendered` (the whole data of a report, up to 34,529). Text written by
a person or an agent is in `run.started` (goal), `evidence.added` (summary,
data), `decision.recorded` (question, options, chosen, rationale),
`memory.written` (content), `output.set` (value), `approval.granted` (note) and,
by way of a report, `artifact.rendered`. `evidence.added` written by `observe`
holds the command line. Whole records were 10 kB to 808 kB.

## Relevant code

To change:

- `packages/core/src/engine/bundle.ts`: what a record is and how it is checked; a reduced record needs a shape of its own here.
- `packages/core/src/engine/advance.ts`: where a run's end is known, after the commit.
- `packages/core/src/engine/runs.ts`: `abort`, the other way a run ends.
- `packages/core/src/engine/context.ts`: where `notify` is declared on the engine's context; sending would be handed in the same way.
- `packages/core/src/engine/engine.ts`: one line per operation.
- `packages/core/src/project/project.ts`: reads project files; wires `notify`.
- `packages/core/src/project/trust.ts`: the list of files a person agrees to; a file that decides what leaves the machine belongs to the same question.
- `packages/core/src/index.ts`: what the package exports.
- `packages/harness/src/sandbox.ts`: `SANDBOX_PROTECTED_PATHS`, the agreed files an agent may not change.
- `apps/cli/src/cli.ts`: the table of commands.
- `packages/core/src/engine/describe.ts`: the text of a status.
- `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`: name every command; a test holds the last to the guide.
- `mise.toml`, `turbo.json`, `.github/workflows/ci.yml`: know only Node today.

To call rather than write again:

- `exportBundle`, `parseBundle`, `verifyBundle`, `bundleSchema`, `MAX_BUNDLE_BYTES` in `packages/core/src/engine/bundle.ts`.
- `sealBundle`, `checkoutSigner`, `sealDigest` in `bundle.ts` and `origin.ts` **[unlanded]**.
- `assertHuman`, `emit`, `parseInput` in `packages/core/src/engine/context.ts`.
- `isNotifyAddress` in `packages/core/src/project/notify.ts`: the rule for an address that may be sent to.
- `canonicalJson`, `sha256` in `packages/shared/src/hash.ts`; `userDirectory` in `packages/shared/src/user_dir.ts`; `writeFileWhole`, `nowIso` and `LilCaddieError` in `packages/shared`.

Tests of this area today: `packages/core/src/engine/bundle.test.ts` (two real
project folders, one record moved between them) and
`packages/core/src/project/notify.test.ts`.

## Constraints

Arrangement:

- (a) Grouped by the part of the product, not by role: `packages/core/src/engine/bundle.ts`, `packages/core/src/memory/decay.ts`.
- (b) A test sits beside its code with the same name: `packages/core/src/engine/bundle.ts` and `packages/core/src/engine/bundle.test.ts`.
- (c) Lower case with underscores: `run_sessions.ts`, `note_drift.ts`. Tests end in `.test.ts`.
- (d) Code used by several packages is in `packages/shared/src/hash.ts` and `packages/shared/src/env.ts`; test helpers in `packages/testing`.
- (e) `core` imports `shared`, never the reverse; `apps/cli` imports `core` and `harness`; no package imports an app. Examples: `packages/core/src/engine/bundle.ts` imports `@lilcaddie/shared`; `apps/cli/src/commands/bundle.ts` imports `@lilcaddie/core`.

Rules and limits:

- `AGENTS.md`: ask the owner before adding a dependency, changing the `events` table or touching `.github/`. `pnpm verify` must exit 0. It runs Turborepo tasks, so a new application takes part only through a `package.json` with those scripts.
- The loop judges tests by `pnpm run test` alone. Kotlin tests count only if that command runs them.
- The seven-day release wait and the install-script list in `pnpm-workspace.yaml` cover npm only. Nothing like them exists for a JVM build.
- `docs/ENGINEERING.md` is written for TypeScript. The repository has no rules for Kotlin or Angular.
- The viewer is React. `packages/viewer/src/web` is not reusable from Angular.
- `apps/cli/package.json` publishes the command line to npm; what is added to `core` ships to every user of lilcaddie, whether or not they use Clubhouse.

## Unknowns

- When the unlanded security work will land. AC-24 to AC-27 need the checkout's seal. It waits for the owner's sign-off in `r_mxntywz0f4e7b1`, and nothing in it is committed.
- Whether a JDK may be installed: `java`, `gradle` and `mvn` are not on this machine. mise can fetch one for the folder; the owner decides.
- Whether the database tests can run here: Docker is installed and its engine was not running (`docker version` could not connect).
- Whether Docker is available on both CI runners in the form the tests need; the workflow was read and not run.
- Whether a Kotlin JSON reader keeps what the canonical form needs (a lone surrogate, a number's value as JavaScript reads it). Needs a trial against records made by lilcaddie.
- How a record behaves on a second machine. No record has crossed machines yet.
