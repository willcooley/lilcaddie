# Approve while away — architecture

## Approach

A signature today covers an event's kind, run, payload and place in the
ledger. This adds, for an answer from a phone, what the phone shows to that
payload. The engine writes the text to be signed into an address of a page on
the project's website; the page shows what the text says and signs that text;
the engine then composes the text again from the record as it stands and
accepts the answer only if the phone's signature holds for it. Nothing the
agent carries is believed: it carries a signature, and the engine supplies the
words. The check is the passkey check that exists, and the events are the
kinds that exist.

## Components

- `packages/core/src/engine/phone_code.ts` — writes and reads what travels through the chat: the address and the codes. New.
- `packages/core/src/engine/phone.ts` — asks for an answer from a phone, or records one. New.
- `packages/core/src/engine/records.ts` — `recordApproval`, taken out of `approveRun`; `settleDecision` takes further fields for its event. Changed. `approveRun` accepts what it accepted and fails as it failed.
- `packages/core/src/engine/engine.ts`, `context.ts`, `status.ts`, `describe.ts`, `packages/core/src/index.ts` — bindings, exports, the status text. Changed.
- `packages/core/src/device/signing_page.ts` — the website's page as text. New.
- `packages/core/src/device/page.ts` — exports the passkey helpers its script holds. Changed.
- `packages/core/src/device/server.ts` — `takeEnrollCode`: keeps a passkey to be confirmed. Changed.
- `packages/core/scripts/site_approve.mjs` — writes the three files of the page to `site/`. New.
- `site/approve.html`, `site/approve.css`, `site/approve.js` — written by it. New.
- `apps/cli/src/commands/device.ts` — `device link`, `device answer`, `device add --site` and `--code`. Changed.

## File placement

- `packages/core/src/engine/phone_code.ts` — used by: the engine folder, the device folder and the command line. Kind: source. Role: a format the engine reads and writes. Copies: `packages/core/src/engine/passkey.ts`, beside it.
- `packages/core/src/engine/phone.ts` — used by: the engine folder. Kind: source. Role: an engine operation. Copies: `packages/core/src/engine/records.ts`, beside it.
- `packages/core/src/device/signing_page.ts` — used by: the site's script. Kind: source. Role: a page as text. Copies: `packages/core/src/device/page.ts`, beside it.
- `packages/core/scripts/site_approve.mjs` — used by: a person changing the page. Kind: script. Role: writes a generated file. Copies: `packages/viewer/scripts/site_docs.mjs`.
- `site/approve.html` — used by: phones. Kind: generated output. Role: a page of the site. Copies: `site/docs.html`.
- `site/approve.css` — used by: `site/approve.html`. Kind: generated output. Role: its stylesheet. Copies: `site/run-graph.js`, a generated file beside its page.
- `site/approve.js` — used by: `site/approve.html`. Kind: generated output. Role: its script. Copies: `site/run-graph.js`.

## Data flow

Enrolling, once, at the computer:

1. The owner types `lilcaddie device add phone --site`. It prints a short address, `…/approve.html#add=phone`, and records nothing.
2. The phone opens it, makes a passkey for `willcooley.github.io`, and shows a code and the key's fingerprint.
3. The owner types `lilcaddie device add phone --code <code>`. `takeEnrollCode` checks the code's size (32 KB at most), its shape and its key, and keeps it to be confirmed. `refuseAgents` decides who may.
4. `lilcaddie device confirm phone` enrolls it, as today, after the owner has compared the fingerprints.

Answering, away:

5. The agent runs `lilcaddie device link [<decision-id>|<run-id>]`. `phoneRequest` finds the phone, the run and the item, refuses where there is none, and composes the text: kind, run, payload with `asked` and `shown`, and the run's newest event. `shown` holds at most 6,000 characters.
6. The agent puts the address in the chat. The text is in the part after `#`, which a browser does not send.
7. The page reads at most 64 KB, takes the text apart, refuses a kind or a shape it does not know, and shows every word of `shown`. Approve signs the text; Reject signs the same text with the kind `decision.rejected`.
8. The page gives a code: the kind, the run, the item, the phone's name, `asked`, the place in the ledger, the tree, and the passkey's proof.
9. The owner pastes it; the agent runs `lilcaddie device answer <code>`. `readAnswerCode` is the one place that checks it: size before anything, then shape and each field's length.
10. `answerFromPhone` decides whether this answer may act on this record: the phone is enrolled on the website's page, the run is live and its pins are unchanged, `asked` is at most an hour old and not in the future, and the place in the ledger and the tree are as they were.
11. In one transaction the engine composes the text from the record as it stands and gives it to a signer that checks the phone's proof against it. If it holds, the event and its projection are written; if not, nothing is. Two answers at once: the first moves the ledger, so the second is for another place and is refused.

## Decisions

- **D-1** Use OPT-2, a signing page on the project's website, at `https://willcooley.github.io/lilcaddie/approve.html`. Why: the owner chose it on 2026-12-20; the page does not come from the computer the agent is on, and nothing need be installed. Reversible: yes; moving the page means enrolling each phone again.
- **D-2** An agent may hand in an answer, and `assertHuman` is not asked there: the proof takes its place. Why: the chat is the only channel the owner has. Only the three kinds of answer pass, and only through `answerFromPhone`. Reversible: yes, by removing the command.
- **D-3** What the phone shows is part of what is signed, and is kept in the event. Why: AC-9; a decision's id says nothing to a reader. Reversible: yes; the fields are optional.
- **D-4** Only a passkey made on the website's page counts through this route. Why: a phone enrolled on a page this computer serves could be shown anything by an agent here. Reversible: yes.
- **D-5** A run's pins are compared before an answer is recorded, and the command needs `lilcaddie trust` as others do. Why: an agent can write `approvers.json`; both notice it. Reversible: yes.
- **D-6** The page's address is a constant and not a setting. Why: a setting is a file an agent can write, and there is one page. Reversible: yes.
- **D-7** The page's passkey helpers are shared with the device page, and the three site files are written from the source with a test that they match. Why: one source for each fact, as `site/docs.html` is kept. Reversible: yes.
- **D-8** A held decision that belongs to no run is answered at the computer. Why: with no run, the place in the ledger moves with everything any session does, so a link would be stale before it was read. Reversible: yes.

## Alternatives rejected

- OPT-1, the page this computer serves: rejected by the owner; it needs a private network, and an agent here can change what the page shows.
- OPT-3, the viewer with a passphrase typed on the phone: rejected because an agent that catches the passphrase once can sign from then on.
- OPT-4, a six-digit code: rejected because the computer must hold the secret, where an agent can read it.
- OPT-5, `@simplewebauthn/server`: rejected because it adds a dependency for a check that exists.
- OPT-6, a terminal on the phone: rejected by the owner; it works without this change and goes on working.
