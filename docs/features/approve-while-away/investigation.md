# Approve while away — investigation

## How it works today

**Who counts as a person.** `assertHuman` (`packages/core/src/engine/context.ts`)
refuses with `E_HUMAN_ONLY` when `agentEnvMarker`
(`packages/shared/src/env.ts`) finds a variable an agent's process carries.
Nothing else is asked, unless approvers are enrolled. `approveRun` and
`resolveDecision` (`packages/core/src/engine/records.ts`) both call it first.

**What a signature covers.** `emitHuman` (`packages/core/src/engine/signing.ts`)
writes every answer. Where approvers are enrolled and no key is there, it
refuses. A signature is over `signedMessage`: the event's kind, the run's id,
the payload, and the hash of the run's newest event, activity aside
(`signingAnchor`). For a decision the payload is its id, the note and the name
(`settleDecision`); **its question and what was chosen are not in the signed
text**. For a run the payload is the phase, the note, the name, whether the run
was escalated, and the working tree's fingerprint (`approvalPayload`).

**A phone today.** `startDeviceServer` (`packages/core/src/device/server.ts`)
serves a page on this computer; an enrolled passkey signs the text
`approvalToSign` gives, and the server calls `approveRun` with a signer that
holds that one signature. `assertionProblem`
(`packages/core/src/engine/passkey.ts`) checks it with Node's own `crypto`: the
site's name, the origin, the challenge, presence and the phone's own lock.
Four things keep it from the case in the idea:

1. `inTheSandbox` (`apps/cli/src/commands/device.ts`) refuses `device approve`
   and `device listen` unless the repository keeps its record in the sandbox.
2. `approvalToSign` refuses a run with a held decision, and there is no
   function giving a decision's text to sign.
3. Nothing in the device server rejects.
4. The page is reached over a network the owner sets up, and is started at a
   terminal beforehand.

**The viewer.** `perform` (`packages/viewer/src/act.ts`) approves, rejects,
aborts and trusts. `view` (`apps/cli/src/commands/view.ts`) gives it actions
only when a person started it and none of `--host`, `--listen`, `--keep-key`
or `--read-only` was given; `packages/viewer/src/server.ts` also asks that the
request came to its own loopback name. A locked key's passphrase is sent to
that process, which unlocks the key with it.

**Checking afterwards.** `signatureProblem` is asked by the approval gate
(`packages/core/src/engine/advance.ts`), by a bundle
(`packages/core/src/engine/bundle.ts`) and by conformance
(`packages/core/src/engine/conformance.ts`). All three already read a
passkey's signature. An approver enrolled later than an event does not count
for it.

**This computer, read on 2026-12-20.** No SSH service is installed, Remote
Desktop is off, and the `tailscale` command is not on the path. The
repository's record is on the host, not in the sandbox.

## Relevant code

- `packages/core/src/engine/records.ts` — `approvalToSign`, `approveRun`, `resolveDecision`, `settleDecision`: a decision's text to sign belongs beside the first; the answers are recorded by the others.
- `packages/core/src/engine/signing.ts` — `emitHuman`, `signedMessage`, `signatureProblem`, `Signer`, `enrollDevice`, `loadApprovers`: reused.
- `packages/core/src/engine/passkey.ts` — `assertionProblem`, `challengeFor`, `passkeyPem`, `clientDataProblem`: reused.
- `packages/core/src/engine/context.ts` — `assertHuman`: the rule a new route has to meet or replace.
- `packages/core/src/engine/engine.ts` — binds the operations.
- `packages/core/src/engine/describe.ts` — writes "Waiting on a human" in the status.
- `packages/core/src/engine/residue.ts` — `residueSent`: what a run rested on, for the phone.
- `packages/core/src/device/server.ts`, `page.ts` — the page and its answer.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS` already holds `decision.approved`, `decision.rejected` and `approval.granted`: no new kind and no change to the table is needed.
- `apps/cli/src/commands/device.ts`, `approval.ts` — the commands.
- `packages/viewer/src/docs/site.ts`, `site/` — the project's public site and how its guide is written.
- `packages/core/src/device/server.test.ts`, `packages/core/src/engine/signing.test.ts`, `apps/cli/src/cli_device.test.ts` — how this area is tested, with a passkey made in software.
- `docs/GUIDE.md`, `docs/THREAT_MODEL.md`, `docs/design/device-approval.md` — what is promised today.

## Constraints

- (a) Source is grouped by the part of the engine it serves: `packages/core/src/engine/`, `packages/core/src/device/`.
- (b) A test sits beside its file: `packages/core/src/engine/passkey.ts` is used by `packages/core/src/engine/signing.test.ts`; `packages/core/src/device/page.test.ts` sits by `packages/core/src/device/page.ts`.
- (c) File names are lower case with underscores: `catch_up.ts`, `cli_device.test.ts`.
- (d) Shared code lives in `packages/shared/src`: `env.ts`, `errors.ts`.
- (e) `packages/core` imports `packages/shared` and never the reverse; `apps/cli` imports packages, and no package imports an app.
- Outside data is parsed with a schema, one transaction writes event and projection, and errors carry a code and a hint (`AGENTS.md`).
- No dependency, no change to the `events` table and no change under `.github/` without the owner's agreement (`AGENTS.md`).
- On 2026-11-30 the owner chose that a phone approves only with the record in the sandbox, because the page it reads comes from this computer (`docs/design/device-approval.md`). On 2026-12-04 they chose that the viewer has no buttons under `--host`.
- Enrolling anyone makes every later approval in that repository need a signature, one typed at a terminal included (`emitHuman`), and stops a run in progress until it is re-pinned.

## Unknowns

- No real phone has made or used a passkey with this code. It takes the owner and a phone.
- Whether `device approve` works from a real container: `docs/GUIDE.md` says it has not been run.
- Whether the owner is willing to install a private network on the computer and the phone.
- `docs/GUIDE.md` says a terminal over SSH on the phone counts as a person's; the code agrees (no marker is set there), but it was not tried here.
