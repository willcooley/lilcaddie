# Clubhouse forwarding base — plan

## Review of inputs

- findings.md against owasp.md: every finding names the code it is in. No
  conflicts.
- findings.md against threat-model.md: every threat that became a Medium
  finding has a task below. No conflicts.
- The owner decided on 2026-12-14 ("Fix all here") that SEC-1, SEC-2 and SEC-6
  are fixed in this run, with SEC-3, SEC-4 and SEC-5. `findings.md` was written
  before that answer and still says it was asked.
- Each fix against its cause:
  - SEC-1: the cause is that one word, "holds", stands for two different
    things. The fix makes the verdict say which was proved and lets a caller
    require signatures. It does not make an unsigned bundle fail by default:
    projects without approvers rely on importing one.
  - SEC-2: the fix in `findings.md` is a chain through every event of a run.
    That would add a field to the payload of every event and change what every
    reader of a payload sees. The plan reaches the same end with less: a
    person's action on a run records, inside what is signed, a digest of every
    event of the run before it (`runHistory`). Removing or changing any earlier event then
    voids the signature. Events after the last such action, and bundles with
    no signature, are covered by the seal of SEC-6. The `events` table is not
    changed; only the payload of a person's events gains one field.
  - SEC-6: a key per checkout, made the first time a bundle is sealed, and a
    list of known checkouts beside the list of approvers. Linking a checkout
    to a server (F-1) is then enrolling this key.
  - SEC-3, SEC-4, SEC-5: the fixes in `findings.md` remove the cause.
- Low findings are not planned and stay open for the owner at sign-off:
  SEC-7, SEC-8, SEC-9, SEC-10, SEC-11, SEC-12, SEC-13. SEC-7's "clean again at
  export" cannot be done as written: changing a payload at export changes its
  hash. It belongs to F-2's design.
- Second visit, 2026-12-14. The first attempt at the fixes showed four things
  this plan had wrong, and the run came back here from the fix phase:
  - Device approval builds the message a passkey signs in `approvalToSign`
    (`packages/core/src/engine/records.ts`), apart from `emitHuman`. With the
    new field in one and not the other, every device approval was refused.
    The rule is now one function, `withRunHistory`, that both call, and the
    unit that owns `records.ts` depends on the one that owns `signing.ts`.
  - The field is named `runHistory`, not `history`. `lilcaddie ledger query`
    prints a payload's keys in order and cuts the line short; `history` came
    before `reason` and pushed a break-glass reason off the line.
  - A run's start time is taken just before its first event is written, so
    the two differ by a moment. The check allows the start to be up to a
    minute before the first event, and never after it.
  - `.lilcaddie/origins.json` was not among the files whose change needs the
    owner's agreement (`TRUSTED_FILES`). It is added, beside `approvers.json`.
  - The guide's web page, `site/docs.html`, is written from the guide's
    sections and held to them by a test, so it is written again in U-4.
  - Two tests of this run were wrong and are corrected in the tests phase: one
    gave a decision a reversibility the engine does not have, and three named
    the field `history`. Two existing tests state a person's event exactly and
    gain the new field there.
- Third visit, 2026-12-14: the code review (`review.md`) sent the work back
  with 27 findings. Each is a task below, or is answered here:
  - R-1, R-13, R-26: corrected in the tests themselves, in the tests phase.
  - R-11, R-12, R-14: answered by new tests (`cli_bundle.test.ts`,
    `origin.test.ts`, and additions to `bundle_proof.test.ts`); the history
    budget R-14 names goes with R-19.
  - R-4: the guide now says what is not covered (task below). Whether taking
    work in should require the seal of a known checkout changes what people
    rely on today, and is put to the owner at sign-off; it is not changed here.
  - R-27: left for the design of F-1, where what a receiver records about a
    bundle is decided, with R-4.
  - R-16: the signing helper and the repeated message are shared (tasks
    below). Merging the approver and checkout loaders into one is left: it
    would rewrite approver code this run did not set out to change.
  - R-21: `since` is kept; it records when a checkout was enrolled, as an
    approver's does.
  - R-24: `AGENTS.md` lists a person's commands and is the owner's file; it is
    named at sign-off and not changed here. The other documents are tasks.
  - R-9 notes the same weakness in `enrollApprover`. That code was there
    before this run and is left, named at sign-off.
- Fourth visit, 2026-12-14: the second review closed all 27 earlier findings
  and made 13 new ones. Each is a task below, or is answered here:
  - R-28: corrected in the test itself, in the tests phase.
  - R-31, R-34, R-35: answered by new tests; the code they pin is as it was.
  - R-30: answered by new tests, and by the task below on a failed removal.
  - R-38: left for F-1, which designs how a checkout is linked to a server;
    named at sign-off.
  - R-40: `HUMAN_EVENT_KINDS` stays exported from `bundle.ts`, the package's
    public name for it before this work; the other half is a task below.
- Fifth visit, 2026-12-14: the third review closed all 40 earlier findings
  and made 3 new ones:
  - R-41: answered by new tests of the fallback's failure paths; the code
    they pin is as it was.
  - R-42: left. The remedy is an export from `packages/shared`, which no unit
    of this plan owns; named for the owner at sign-off.
  - R-43: a task below.
- Unknowns carried forward: a lilcaddie older than this change refuses a
  sealed bundle, because its schema allows no unknown field. Whether the
  markdown patterns can be made slow (TM-41) is still not measured.

## Approach

U-1 comes first. U-2 and U-3 call what U-1 adds and touch separate files, so
they can be built at the same time after it. U-5 follows U-3. U-4 is the bundle itself, with the command and the
documents that describe it; it calls what U-1 and U-3 add, so it comes last.
Inside U-4 the order is: refuse bad input first (SEC-4), then the checks that
need no new data (SEC-5), then the two that read new fields (SEC-2, SEC-6),
then the verdict and the command that reports it (SEC-1), then the documents.

## Work units

### U-1 What a person's action commits to

Files: `packages/core/src/engine/signing.ts`
Depends on: none

- [x] T-1 [SEC-2] Add `historyOf`, the SHA-256 of a list of event hashes joined in order (`packages/core/src/engine/signing.ts`)
- [x] T-2 [SEC-2] Add `runHistory`, `historyOf` the hashes of a run's events before a given one, activity aside (`packages/core/src/engine/signing.ts`)
- [x] T-3 [SEC-2] Add `withRunHistory`, which returns a payload with `runHistory` added for an action on a run, unchanged for an action on none (`packages/core/src/engine/signing.ts`)
- [x] T-4 [SEC-2] In `emitHuman`, sign and record the payload `withRunHistory` returns (`packages/core/src/engine/signing.ts`)
- [x] T-44 [R-2] Define the kinds of event a person emits once, in `signing.ts`, with `waiver.recorded` among them (`packages/core/src/engine/signing.ts`)
- [x] T-45 [R-2] Type the `kind` that `emitHuman` takes from that list; its callers are in `advance.ts`, `invariants.ts`, `records.ts`, `runs.ts` and `waivers.ts` and pass kinds already in it (`packages/core/src/engine/signing.ts`)
- [x] T-46 [R-18] Drop the `seq` parameter of `runHistory`, which every caller passes as null (`packages/core/src/engine/signing.ts`)
- [x] T-47 [R-19] Add a running form of `historyOf` that gives the digest at each event without digesting the earlier hashes again (`packages/core/src/engine/signing.ts`)
- [x] T-48 [R-16] Export the Ed25519 signing of a message that `loadSigner` does, for `origin.ts` to call (`packages/core/src/engine/signing.ts`)
- [x] T-49 [R-16] Define the "is not an Ed25519 public key" text once, exported for `origin.ts` (`packages/core/src/engine/signing.ts`)
- [x] T-83 [R-37] Make the comment on the kinds a person emits say a waiver is a person's unless its payload says an agent recorded it (`packages/core/src/engine/signing.ts`)
- [x] T-84 [R-40] Stop exporting `historyOf`, which only its own file reads (`packages/core/src/engine/signing.ts`)

### U-2 Recorded text

Files: `packages/core/src/engine/records.ts`
Depends on: U-1

- [x] T-5 [SEC-3] Pass a decision's question, choice and rationale through `withoutSecrets` before `decision.recorded` is written (`packages/core/src/engine/records.ts`)
- [x] T-6 [SEC-3] Pass each of a decision's options through `withoutSecrets` before `decision.recorded` is written (`packages/core/src/engine/records.ts`)
- [x] T-7 [SEC-3] Pass an output's value, when it is a string, through `withoutSecrets` after `checkOutput` has accepted it (`packages/core/src/engine/records.ts`)
- [x] T-50 [R-6] In `setOutput`, refuse a string that `withoutSecrets` would change, with `E_INVALID_INPUT`, in place of recording it cleaned (`packages/core/src/engine/records.ts`)
- [x] T-8 [SEC-2] In `approvalToSign`, build the message a device signs from the payload `withRunHistory` returns, so that it is the one `emitHuman` signs (`packages/core/src/engine/records.ts`)
- [x] T-85 [R-33] In the refusal of an output, name the kind of secret matched, and say of one too long to check that it is too long (`packages/core/src/engine/records.ts`)

### U-3 A checkout's own key

Files: `packages/core/src/engine/origin.ts`, `packages/core/src/engine/README.md`, `packages/core/src/project/trust.ts`, `packages/core/src/project/README.md`
Depends on: U-1

- [x] T-9 [SEC-6] Add `checkoutSigner`, which reads this checkout's Ed25519 key from its state folder or makes one readable by its owner only (`packages/core/src/engine/origin.ts`)
- [x] T-10 [SEC-6] Add `sealDigest`, which signs a digest with that key and returns the checkout's id, its public key and the signature (`packages/core/src/engine/origin.ts`)
- [x] T-11 [SEC-6] Add `loadOrigins`, which reads `.lilcaddie/origins.json` through a zod schema, as `loadApprovers` reads `approvers.json` (`packages/core/src/engine/origin.ts`)
- [x] T-12 [SEC-6] Add `enrollOrigin`, which adds a checkout to that file, refusing an agent with `assertHuman` (`packages/core/src/engine/origin.ts`)
- [x] T-13 [SEC-6] Add `originProblem`, which checks a seal against a digest and the known checkouts (`packages/core/src/engine/origin.ts`)
- [x] T-14 [SEC-6] List `origin.ts` in the engine folder's README (`packages/core/src/engine/README.md`)
- [x] T-15 [SEC-6] Add `origins.json` to `TRUSTED_FILES`, so that a change to the known checkouts needs the owner's agreement (`packages/core/src/project/trust.ts`)
- [x] T-51 [R-15] Take the state folder as the argument of `checkoutSigner` and `sealDigest`, removing the import of `../project/locate.js` (`packages/core/src/engine/origin.ts`)
- [x] T-52 [R-8] Write a new key whole to a temporary file and link it into place, so the key file is never seen half-made (`packages/core/src/engine/origin.ts`)
- [x] T-53 [R-8] Say of an empty key file that it may still be being written, before saying it can be deleted (`packages/core/src/engine/origin.ts`)
- [x] T-54 [R-9] In `enrollOrigin`, refuse text that holds a private key or anything beside one public key (`packages/core/src/engine/origin.ts`)
- [x] T-55 [R-9] In `enrollOrigin`, store the public key exported again from the parsed key (`packages/core/src/engine/origin.ts`)
- [x] T-56 [R-16] Sign with the helper `signing.ts` exports, and use its text for a key that is not Ed25519 (`packages/core/src/engine/origin.ts`)
- [x] T-57 [R-20] Rename `originProblem` to `originStanding` (`packages/core/src/engine/origin.ts`)
- [x] T-58 [R-21] Refuse a seal whose signature is not canonical base64 (`packages/core/src/engine/origin.ts`)
- [x] T-59 [R-21] Refuse, in the schema of `origins.json` and in `enrollOrigin`, a name that repeats or holds a control character (`packages/core/src/engine/origin.ts`)
- [x] T-60 [R-21] Sign a labelled message that names what is sealed, in place of the bare digest (`packages/core/src/engine/origin.ts`)
- [x] T-61 [R-23] In `loadOrigins`, read only a missing file as no checkouts; any other failure to read is `E_STORE` (`packages/core/src/engine/origin.ts`)
- [x] T-62 [R-24] List `origins.json` and `state/checkout.key` in the project folder's README (`packages/core/src/project/README.md`)
- [x] T-86 [R-29] Where the link fails for another reason than the key being there already, create the key file exclusively and write it (`packages/core/src/engine/origin.ts`)
- [x] T-87 [R-30] Report a temporary file that could not be removed as `E_STORE`, naming it (`packages/core/src/engine/origin.ts`)

### U-4 The bundle

Files: `packages/core/src/engine/bundle.ts`, `packages/core/src/engine/engine.ts`, `apps/cli/src/commands/bundle.ts`, `apps/cli/src/commands/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/security.ts`, `site/docs.html`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/agent-instructions/lilcaddie/conventions.md`
Depends on: U-1, U-3

- [x] T-16 [SEC-4] In `parseBundle`, refuse text longer than `MAX_BUNDLE_BYTES` (`packages/core/src/engine/bundle.ts`)
- [x] T-17 [SEC-4] In `parseBundle`, refuse a value nested deeper than a fixed depth, found by a walk that does not recurse (`packages/core/src/engine/bundle.ts`)
- [x] T-18 [SEC-4] In `parseBundle`, refuse an object that holds a `__proto__` key (`packages/core/src/engine/bundle.ts`)
- [x] T-19 [SEC-4] In `parseBundle`, turn any other failure of parsing into `E_INVALID_INPUT`, keeping its cause (`packages/core/src/engine/bundle.ts`)
- [x] T-20 [SEC-5] In `verifyBundle`, report a run whose loop or goal differs from its `run.started` event (`packages/core/src/engine/bundle.ts`)
- [x] T-21 [SEC-5] In `verifyBundle`, report a run that starts after its first event, or more than a minute before it (`packages/core/src/engine/bundle.ts`)
- [x] T-22 [SEC-5] In `verifyBundle`, report a head whose number is the last event's and whose hash is not (`packages/core/src/engine/bundle.ts`)
- [x] T-23 [SEC-2] In `verifyBundle`, recompute `runHistory` with `historyOf` for each of a person's events that carries one, reporting a difference (`packages/core/src/engine/bundle.ts`)
- [x] T-24 [SEC-6] Allow an optional `origin` in `bundleSchema`, of the shape `originSealSchema` (`packages/core/src/engine/bundle.ts`)
- [x] T-25 [SEC-6] Add `sealBundle`, which returns a bundle with `origin` from `sealDigest` over the bundle without it (`packages/core/src/engine/bundle.ts`)
- [x] T-26 [SEC-6] In `verifyBundle`, check `origin` with `originProblem`, reporting in the verdict which checkout sealed it and whether it is known (`packages/core/src/engine/bundle.ts`)
- [x] T-27 [SEC-1] Add `proved` to `BundleVerdict`: `consistency` unless every one of a person's events is signed by an enrolled key, then `approvals` (`packages/core/src/engine/bundle.ts`)
- [x] T-28 [SEC-1] [SEC-6] Give `verifyBundle` an options argument, `requireSigned` and `requireOrigin`, each turning what is missing into a problem; its callers `Engine.verifyBundle` and `claims.ts` keep today's behaviour by leaving it out (`packages/core/src/engine/bundle.ts`)
- [x] T-29 [SEC-6] In `Engine.exportBundle`, seal the bundle when asked to (`packages/core/src/engine/engine.ts`)
- [x] T-30 [SEC-1] [SEC-6] In `Engine.verifyBundle`, pass the known checkouts from `loadOrigins` with the caller's options; its callers are `heldBundle` and the `bundle verify` command (`packages/core/src/engine/engine.ts`)
- [x] T-31 [SEC-6] Add `Engine.origin`, which returns this checkout's id and public key from `checkoutSigner` (`packages/core/src/engine/engine.ts`)
- [x] T-32 [SEC-6] Add `Engine.enrollOrigin`, which calls `enrollOrigin` (`packages/core/src/engine/engine.ts`)
- [x] T-33 [SEC-1] In `printVerdict` and `verdictJson`, say what was proved (`apps/cli/src/commands/bundle.ts`)
- [x] T-34 [SEC-6] In `printVerdict` and `verdictJson`, say which checkout sealed the bundle (`apps/cli/src/commands/bundle.ts`)
- [x] T-35 [SEC-1] [SEC-6] Give `bundle verify` the flags `--require-signed` and `--require-origin` (`apps/cli/src/commands/bundle.ts`)
- [x] T-36 [SEC-6] Make `bundle export` seal what it writes (`apps/cli/src/commands/bundle.ts`)
- [x] T-37 [SEC-6] Add `bundle origin`, which prints this checkout's id and public key (`apps/cli/src/commands/bundle.ts`)
- [x] T-38 [SEC-6] Add `bundle enroll <name> <key>`, for a person only, which calls `Engine.enrollOrigin` (`apps/cli/src/commands/bundle.ts`)
- [x] T-39 [SEC-1] [SEC-6] Describe the new flags and commands in the commands README (`apps/cli/src/commands/README.md`)
- [x] T-40 [SEC-1] [SEC-6] Describe the new flags and commands in the guide's commands section (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-41 [SEC-1] [SEC-6] Write the guide's web page again from its sections, with `pnpm --filter @lilcaddie/viewer docs:site` (`site/docs.html`)
- [x] T-42 [SEC-1] [SEC-2] [SEC-6] Say in the guide what a verified bundle proves (`docs/GUIDE.md`)
- [x] T-43 [SEC-2] [SEC-6] Describe `runHistory` and `origin` where the architecture describes bundles and signatures (`docs/ARCHITECTURE.md`)
- [x] T-63 [R-2] Take the kinds of event a person emits from `signing.ts`, keeping the export `HUMAN_EVENT_KINDS` for its readers (`packages/core/src/engine/bundle.ts`)
- [x] T-64 [R-2] In `verifyBundle`, count `waiver.recorded` as a person's action only where its payload says no agent recorded it (`packages/core/src/engine/bundle.ts`)
- [x] T-65 [R-3] Make `proved` null where the bundle does not hold (`packages/core/src/engine/bundle.ts`)
- [x] T-66 [R-5] In `verifyBundle`, report a run whose loop hash differs from the `hash` its `run.started` event records (`packages/core/src/engine/bundle.ts`)
- [x] T-67 [R-17] In `parseBundle`, measure the size limit in bytes (`packages/core/src/engine/bundle.ts`)
- [x] T-68 [R-17] In `parseBundle`, refuse a number that is not finite (`packages/core/src/engine/bundle.ts`)
- [x] T-69 [R-19] In `verifyBundle`, check each recorded run history against the running digest, removing the budget and its message (`packages/core/src/engine/bundle.ts`)
- [x] T-70 [R-20] Rename the local `originOf` to `sealOf`, calling `originStanding` (`packages/core/src/engine/bundle.ts`)
- [x] T-71 [R-15] Make `sealBundle` take the state folder (`packages/core/src/engine/bundle.ts`)
- [x] T-72 [R-15] In `Engine`, pass the state folder of its store to `sealBundle` and `checkoutSigner` (`packages/core/src/engine/engine.ts`)
- [x] T-73 [R-22] Make `Engine.exportBundle` take a `RunId` again (`packages/core/src/engine/engine.ts`)
- [x] T-74 [R-3] In `printVerdict` and `verdictJson`, print what was proved only where something was (`apps/cli/src/commands/bundle.ts`)
- [x] T-75 [R-25] After `bundle enroll`, say that the project needs `lilcaddie trust` again (`apps/cli/src/commands/bundle.ts`)
- [x] T-76 [R-17] Remove the command line's own size check where `parseBundle` now makes it, if no file is read whole before it (`apps/cli/src/commands/bundle.ts`)
- [x] T-77 [R-4] Say in the guide that events after a person's last action are covered only by a seal, and that taking work in does not ask for one (`docs/GUIDE.md`)
- [x] T-78 [R-7] Say in the architecture that the key's owner-only mode does nothing on Windows (`docs/ARCHITECTURE.md`)
- [x] T-79 [R-24] Add `origins.json` to the agreed files in the guide's security section (`packages/viewer/src/docs/sections/security.ts`)
- [x] T-80 [R-24] Add `bundle enroll` to the conventions' list of a person's commands (`docs/agent-instructions/lilcaddie/conventions.md`)
- [x] T-81 [R-24] Write the guide's web page again from its sections (`site/docs.html`)
- [x] T-88 [R-32] In `Engine.verifyBundle`, read the known checkouts only where the bundle is sealed or a known checkout is required (`packages/core/src/engine/engine.ts`)
- [x] T-89 [R-36] Say in the architecture that, of a recorded waiver, only `agent` is looked at (`docs/ARCHITECTURE.md`)
- [x] T-90 [R-39] Add `bundle enroll` to the table of what only a person may do (`packages/viewer/src/docs/sections/security.ts`)
- [x] T-91 [R-39] Say in the status row for run bundles that seals are built and none has been checked on another machine (`docs/GUIDE.md`)
- [x] T-92 [R-39] Write the guide's web page again from its sections (`site/docs.html`)
- [x] T-93 [R-43] Say that a malformed list of known checkouts is refused as `E_INVALID_DEFINITION` and one that cannot be read as `E_STORE` (`docs/ARCHITECTURE.md`)

### U-5 The sandbox's protected files

Files: `packages/harness/src/sandbox.ts`
Depends on: U-3

- [x] T-82 [R-10] Add `.lilcaddie/origins.json` to `SANDBOX_PROTECTED_PATHS`, beside `approvers.json` (`packages/harness/src/sandbox.ts`)
