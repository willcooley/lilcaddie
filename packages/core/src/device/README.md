# device

A phone or a security key as an approver, by its passkey. Started with
`lilcaddie device add`, `device confirm` and `device approve`. The design, and
what it does not prove, are in
[`docs/design/device-approval.md`](../../../../docs/design/device-approval.md).

| Module      | Holds                                                              |
| ----------- | ------------------------------------------------------------------ |
| `server.ts` | `startDeviceServer`: one page, served for one answer, then stopped |
| `page.ts`   | That page, its stylesheet and its script, as text                  |

The check of a passkey's signature is not here: it is
`../engine/passkey.ts`, because every gate that reads an approval uses it
(`signatureProblem` in `../engine/signing.ts`).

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

## What it does not do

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
