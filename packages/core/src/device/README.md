# device

A phone or a security key as an approver, by its passkey. Started with
`lilcaddie device add`, `device confirm` and `device approve`. A phone can also
answer from the chat, on a page on the project's website. The design of both,
and what they do not prove, are in
[`docs/design/device-approval.md`](../../../../docs/design/device-approval.md).

| Module            | Holds                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `server.ts`       | `startDeviceServer`: one page, served for one answer, then stopped                                   |
| `page.ts`         | That page, its stylesheet and its script, as text; and the styles and passkey helpers both pages use |
| `signing_page.ts` | The website's page, as text: a phone makes a passkey there, or answers a request                     |

The page lists what the run rested on before it asks for the passkey, and
offers no approval where that cannot be read.

The check of a passkey's signature is not here: it is
`../engine/passkey.ts`, because every gate that reads an approval uses it
(`signatureProblem` in `../engine/signing.ts`).

## The website's page

`site/approve.html`, `approve.css` and `approve.js` are written from
`signing_page.ts`, and a test holds them to it. Never edit them by hand:

```sh
pnpm --filter @lilcaddie/core build && pnpm --filter @lilcaddie/core site:approve
```

- **It shows what it signs.** What is asked is read from the very text the
  phone signs. A request with a field the page does not know, or one cut on
  the way, is not offered for signing, and hidden characters are shown as
  `[U+XXXX]`.
- **It sends nothing.** The request is in the address after the `#`, and the
  answer is a code the person copies.
- **It is published from `main`**, so a change to it reaches phones only with
  a release. An engine that asks for a new field needs the page that shows it
  to be published first.

What it is asked, and what it gives back, is composed and checked in
`../engine/phone.ts` and `../engine/phone_code.ts`. `takeEnrollCode` in
`server.ts` keeps the passkey from an enrollment code where `device add` keeps
one from its own page, for `device confirm` to enroll.

## What the server is

It is not the viewer, whose buttons work only on the machine it was
started on, and never sign with a passkey. This is a second
server a person starts at a terminal for one thing:

```
the terminal                 the device                        the record
────────────                 ──────────                        ──────────
device add phone      →      opens the page, makes a passkey
                             sends its public key        →     ~/.lilcaddie/devices/phone.json
fingerprint printed          fingerprint worked out there
device confirm phone  →                                        .lilcaddie/approvers.json

device approve        →      opens the page, sees the run
                             signs the challenge         →     checked against the enrolled key
                                                               approval.granted, signed
```

- **The challenge is the approval.** It is the hash of exactly the text
  `lilcaddie approve` would sign: the event, the run, the phase, the working
  tree's fingerprint and the hash of the ledger's newest event
  (`Engine.approvalToSign`).
- **The engine does the approving.** The server opens the project with a
  signer that has one signature, for that one text, and calls
  `approveRun`. If the record or the tree moved since the page was shown,
  the engine asks for another text to be signed, and nothing is recorded.
- **Nothing is enrolled by the page.** A passkey that was made waits in the
  person's own directory. `device confirm` enrolls it, after the person
  has compared the fingerprint the terminal printed with the one the
  device worked out for itself.

## What keeps it narrow

- It refuses to start inside an agent's process.
- It listens on the loopback address unless told otherwise, answers only
  under the names it was started for, and those names are the only sites
  a passkey it handles may be for.
- Everything but the page's three files needs the key the printed address
  carries, kept in a cookie no script can read.
- It takes one `POST`, of one shape, of at most 32 KB.
- Five answers that do not hold and it gives up. Ten minutes and it gives
  up. One answer that holds and it is done.

## What the server does not do

- **Approve a run with questions waiting.** That is several events; a
  device signs one. They are settled at a terminal.
- **Reject, break glass or re-pin.** Only an approval of a run.
- **Read attestation.** Which make of device it was is neither asked for
  nor checked, which is why no CBOR parser is needed.
- **Decide where it may run.** That `device approve` is only for a
  repository that keeps its record in the sandbox is the command's rule
  (`apps/cli/src/commands/device.ts`), not this server's.

## Adding to it

- **Another thing a device may do** (a rejection): a new `DeviceTask`, the
  text to sign from the engine as `approvalToSign` gives it for an
  approval, and the engine operation called with the one-signature signer.
- **Another kind of key**: `passkey.ts` reads ES256 only. A second
  algorithm is a second branch in `passkeyKeyOf` and `assertionProblem`,
  and a second entry in the page's `pubKeyCredParams`.
