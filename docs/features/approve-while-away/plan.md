# Approve while away — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code; the text of a decision is not signed today, so AC-9 needs it in the payload. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task, except a false page published on the website, which T-20 writes down. No conflicts.
- research.md against investigation.md: OPT-2 uses the passkey check that is here and adds no dependency. No conflicts.
- Unknowns carried forward: a real phone, and passkeys in the Claude app's own browser, need the owner. A run that waits for a person is escalated, and the stop hook leaves an escalated run alone, so a link outlives the end of the agent's turn.
- review.md R-8 and R-9 are left for the owner: both change `AGENTS.md` and the conventions, and R-8 loosens a rule agents are held to, so an agent does not make it on its own. The report asks for it.
- Names: "request", "answer", "proof" and "phone" are used as spec.md defines them.

## Approach

The engine comes first (U-1), because it fixes the text that is signed. The
page (U-2) needs that text's shape and the code's format, and the commands
(U-3) need both. The documents (U-4) come last.

## Work units

### U-1 The engine takes an answer from a phone

Files: `packages/core/src/engine/phone_code.ts`, `packages/core/src/engine/phone.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`, `packages/core/src/index.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/orchestrator/git_filters.ts`
Depends on: none

- [x] T-1 [AC-21] Add the code a phone gives, refused past 32 KB before it is decoded (`packages/core/src/engine/phone_code.ts`)
- [x] T-2 [AC-7] [AC-8] Add the address of a request on the website's page, holding the text to be signed (`packages/core/src/engine/phone_code.ts`)
- [x] T-3 [AC-20] Split recording an approval from `approveRun`, which keeps its `assertHuman` (`packages/core/src/engine/records.ts`)
- [x] T-4 [AC-9] [AC-11] Add what a request shows, cut to 6,000 characters with a mark (`packages/core/src/engine/phone.ts`)
- [x] T-5 [AC-5] [AC-6] [AC-10] [AC-22] Add `phoneRequest`, one request for one decision or run (`packages/core/src/engine/phone.ts`)
- [x] T-6 [AC-1] [AC-2] [AC-3] [AC-4] [AC-23] Add `answerFromPhone`, recording through `settleDecision` or the split approval with a one-signature signer (`packages/core/src/engine/phone.ts`)
- [x] T-7 [AC-12] [AC-13] [AC-14] Refuse an answer whose proof is absent, by no enrolled phone or for something else (`packages/core/src/engine/phone.ts`)
- [x] T-8 [AC-15] [AC-16] [AC-17] [AC-18] Refuse an answer to a request that is used, overtaken or too old (`packages/core/src/engine/phone.ts`)
- [x] T-9 [AC-24] Keep the signature in the form `signatureProblem` reads (`packages/core/src/engine/phone.ts`)
- [x] T-10 [AC-1] Bind both operations on the engine (`packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`)
- [x] T-11 [AC-25] Say in the status how the owner answers from a phone (`packages/core/src/engine/context.ts`, `packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`)
- [x] T-25 [R-1] Give no request for a run, and take no answer, where its files cannot be fingerprinted (`packages/core/src/engine/phone.ts`)
- [x] T-26 [R-2] Show the name of the repository and not of the folder, and refuse where the record in use is not its own (`packages/core/src/engine/phone.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/orchestrator/git_filters.ts`)
- [x] T-27 [R-6] Put why a run stopped in what the phone shows (`packages/core/src/engine/phone.ts`)
- [x] T-28 [R-7] Say, where a proof does not hold, that what was shown may have changed since (`packages/core/src/engine/phone.ts`)
- [x] T-29 [R-10] Export `websitePhones` (`packages/core/src/index.ts`)
- [x] T-34 [R-15] Name a bare repository kept in a hidden folder by the folder above (`packages/core/src/orchestrator/worktree.ts`)

### U-2 The signing page

Files: `packages/core/src/device/page.ts`, `packages/core/src/device/signing_page.ts`, `packages/core/src/device/server.ts`, `packages/core/scripts/site_approve.mjs`, `packages/core/package.json`, `site/approve.html`, `site/approve.css`, `site/approve.js`, `.prettierignore`
Depends on: U-1

- [x] T-12 [AC-9] Share the device page's passkey helpers with the new page (`packages/core/src/device/page.ts`)
- [x] T-13 [AC-7] [AC-8] [AC-9] Add the page, which shows what it parses from the text it signs (`packages/core/src/device/signing_page.ts`)
- [x] T-14 [AC-1] [AC-2] [AC-3] Give the code to copy after the owner approves or rejects (`packages/core/src/device/signing_page.ts`)
- [x] T-15 [AC-19] Keep a passkey made on the website's page, from its code, to be confirmed (`packages/core/src/device/server.ts`)
- [x] T-16 [AC-7] Write the page out for the website (`packages/core/scripts/site_approve.mjs`, `packages/core/package.json`, `site/approve.html`, `site/approve.css`, `site/approve.js`, `.prettierignore`)
- [x] T-30 [R-4] [R-5] [R-11] Mark every character that shows nothing, and marks heaped past the third (`packages/core/src/device/signing_page.ts`, `site/approve.js`)
- [x] T-31 [R-3] [R-6] Show why the run stopped, and offer nothing for a request that is old, ahead of the phone's clock or without a fingerprint (`packages/core/src/device/signing_page.ts`, `site/approve.js`)
- [x] T-35 [R-14] Build the pattern for unseen characters where its failure is told (`packages/core/src/device/signing_page.ts`, `site/approve.js`)

### U-3 The commands

Files: `apps/cli/src/commands/device.ts`
Depends on: U-1, U-2

- [x] T-17 [AC-19] [AC-22] Add `--site` and `--code` to `device add`, for a person only (`apps/cli/src/commands/device.ts`)
- [x] T-18 [AC-5] [AC-6] [AC-22] Add `device link` (`apps/cli/src/commands/device.ts`)
- [x] T-19 [AC-1] [AC-2] [AC-3] [AC-12] Add `device answer` (`apps/cli/src/commands/device.ts`)

### U-4 The documents

Files: `docs/GUIDE.md`, `docs/THREAT_MODEL.md`, `docs/design/device-approval.md`, `packages/core/src/device/README.md`, `packages/core/src/engine/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`
Depends on: U-3

- [x] T-20 [AC-9] [AC-13] Say what the new route proves, with its open holes (`docs/THREAT_MODEL.md`, `docs/design/device-approval.md`, `packages/viewer/src/docs/sections/security.ts`)
- [x] T-21 [AC-22] [AC-25] Say how to enroll a phone on the website's page (`docs/GUIDE.md`, `packages/core/src/device/README.md`, `packages/core/src/engine/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-22 [AC-25] Say in the how-to page that a phone enrolled on the website's page can answer (`packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`)
- [x] T-32 [R-1] [R-2] [R-3] Say what binds an agent and what does not: the hour does not (`docs/THREAT_MODEL.md`, `docs/GUIDE.md`, `docs/design/device-approval.md`, `packages/viewer/src/docs/sections/security.ts`, `site/docs.html`)
- [x] T-36 [R-12] [R-13] Say that the name is no proof, and that a flagged file can change unseen (`docs/THREAT_MODEL.md`, `docs/GUIDE.md`, `docs/design/device-approval.md`, `packages/viewer/src/docs/sections/security.ts`, `site/docs.html`)

### U-5 What else says how a person approves

Added on the way back through the tests phase: building U-4 showed that these
say an answer can be given only at the computer.

Files: `apps/cli/src/commands/readiness.ts`, `apps/cli/src/guide.test.ts`, `apps/cli/src/commands/README.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `site/index.html`
Depends on: U-3

- [x] T-23 [AC-22] [AC-25] Say in `doctor --away` that such a phone can answer from the chat, and how to enroll one (`apps/cli/src/commands/readiness.ts`)
- [x] T-24 [AC-25] Correct the documents that say only a terminal approves (`apps/cli/src/commands/README.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `site/index.html`)
- [x] T-33 [R-10] Call `websitePhones` (`apps/cli/src/commands/readiness.ts`)
- [x] T-37 [R-16] Say that a run is approved so only in a git repository (`apps/cli/src/commands/readiness.ts`)
- [x] T-38 [AC-25] Take the pattern out of the guide test the scanner names, SEC-1 of security.md (`apps/cli/src/guide.test.ts`)
