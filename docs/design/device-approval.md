# Approval from a device you hold: a design to agree

**Status: agreed by the owner on 2026-11-30, with the three
recommendations below, and built.** `ROADMAP.md` §6 and §7 said this needed
a design the owner agrees before any code, because it changes who lilcaddie
takes to be a person. This is that design, with what was built against it
at the end. It has not been used with a real phone. A second route, through
the project's website, was agreed and built later:
[below](#the-website-route-answering-from-the-chat).

## What it is for

Today a run that waits for approval waits for `lilcaddie approve` typed at a
terminal on the machine. From a phone that means an SSH app. The request is
to approve from the phone itself: read what is waiting in the viewer's
Inbox, and approve it there with the phone's own lock (a fingerprint, a
face).

## What must stay true

1. **An agent cannot approve.** Not by running a command, not by reading a
   file, not by calling the viewer.
2. **An approval says what was approved.** It is bound to one run, one
   phase and the place in the ledger it was given at, so it cannot be kept
   and used later, or moved to another run.
3. **A project that has not asked for this is unchanged.** No new way in
   exists until a person adds one, at a terminal.

## The design

A passkey, which is the WebAuthn standard every phone browser has. The
private key is made in the phone's secure hardware and never leaves it. The
machine holds the public key only, so nothing an agent can read on the
machine can approve.

**Enrolling a device** (once, at a terminal on the machine; human-only):

1. `lilcaddie approver add-device <name>` prints an address of the viewer and
   waits.
2. The phone opens it and makes a passkey. The page sends the public key
   back.
3. The terminal shows the key's fingerprint, and the phone shows the same.
   The person compares them and confirms at the terminal.
4. The public key goes into `.lilcaddie/approvers.json`, beside the keys
   enrolled today. That file is in git and is covered by `lilcaddie trust`,
   so adding a device is reviewed like any change to who may approve.

**Approving:**

1. The Inbox shows what waits, as it does now, with an Approve button
   where the project has an enrolled device.
2. The server makes a challenge: the hash of the run's id, the phase, what
   is being approved, and the ledger's newest hash.
3. The phone signs it with the passkey, after its own lock.
4. The server checks the signature against the enrolled public key, checks
   the challenge is the one for the ledger as it now stands, and records
   the approval as the signed approvals of today are recorded, with the
   device's name as the approver.

**No dependency is needed.** A passkey made with the `ES256` algorithm is
checked with Node's own `crypto`: the browser hands over the public key in
a form Node reads, and the signature is over two fields the server already
has. The part of WebAuthn that needs a parser (attestation, which says
which make of device it was) is not used. If the owner would rather not
have that code written here, `@simplewebauthn/server` is the usual library:
MIT, about 12 million downloads a week on npm (week to 2026-11-29), ten
dependencies of its own.

## What it does not prove

The phone signs a challenge. **What the phone's screen said the challenge
was for is shown by a page this machine serves.** An agent that can write
lilcaddie's own files, or the viewer's, could show "approve the typo fix" and
have the phone sign an approval of something else. The phone cannot tell.

This is the limit `signing.ts` already states for a passphrase: it holds
against an agent that reads files, and not against one that replaces the
program. It is closed the same way, by keeping the agent where it cannot
write lilcaddie: `lilcaddie sandbox`. So a device approval proves "the holder
of this phone approved this challenge", and proves what the challenge meant
only where the agent is in the sandbox.

Two smaller limits:

- A passkey works only on a page served over `https`, or on `localhost`.
  So it needs the private network's own proxy, or a forwarded port.
- A passkey is tied to the name the page was opened under. Enrolled under
  one name, it does not work under another.

## What changes in lilcaddie

| Part              | Change                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| `approvers.json`  | A second kind of key: a passkey, with the name it is tied to                                                    |
| The viewer        | Its first two requests that are not `GET`: one to enroll, one to approve. Today it is read-only by construction |
| `signing.ts`      | Checks a passkey's signature as well as an Ed25519 one                                                          |
| The approval gate | Unchanged: it already asks for an approval by an enrolled approver                                              |
| The CLI           | `lilcaddie approver add-device`, human-only                                                                     |

## The three decisions

1. **Where the write goes.** The viewer could accept an approval itself,
   which ends "the viewer is read-only by construction". Or a second small
   server could, started only by `lilcaddie approve --from-device` and
   stopped when it has one answer, which keeps the viewer read-only and
   means the phone opens a second address. **Recommended: the second
   server**, because the viewer's read-only rule is one of the few things
   here that needs no argument.
2. **Whether to accept the limit above outside the sandbox.** The choices:
   allow device approval anywhere and say plainly what it proves; or allow
   it only for a repository that keeps its record in the sandbox
   (`lilcaddie sandbox on`). **Recommended: only with the sandbox**, since
   otherwise it is weaker than it looks, and looks stronger than a typed
   command.
3. **Write the check here, or take the library.** **Recommended: write
   it**, about a hundred lines, with the standard's own test vectors, and
   no new dependency.

Not in this design, and not proposed: approving a kind of thing in advance
("any run whose gates pass may merge"). That is a standing approval, which
is a policy, and `ROADMAP.md` §6 already sets it apart.

## What was built

The commands are `lilcaddie device add`, `device confirm` and
`device approve`, in place of the names used above (`approver add-device`,
`approve --from-device`): three verbs under one noun read better.

| Decision               | Built as                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A second server        | `startDeviceServer` (`packages/core/src/device/server.ts`): one page, one answer, ten minutes at most. The viewer is unchanged                   |
| Only with the sandbox  | `device approve` is refused on a machine unless the repository keeps its record in the sandbox, and is then served from a container of the image |
| The check written here | `packages/core/src/engine/passkey.ts`, on Node's `crypto`. No dependency was added                                                               |

Three things that differ from the design, or that it did not say:

- **Enrolling takes two commands, not a prompt.** `device add` leaves the
  passkey in the person's own directory (`~/.lilcaddie/devices/<name>.json`)
  and `device confirm` enrolls it. No command waits on typed input.
- **A device approves a run only when no question waits.** Approving a
  run with pending decisions is several events, each signed, and a device
  signs one thing at a time. Those are settled at a terminal.
- **The sandbox closes less than the design said.** With the record in the
  sandbox, the page is served by the lilcaddie in the image, which an agent
  on the machine cannot rewrite. An agent on the machine that can stand
  between the phone and that container (its own server on the port, the
  proxy's configuration) can still show one thing and have another
  signed. Only an agent that is itself in the sandbox is kept out.

Not verified: a real phone or security key; `device approve` in a real
container, where a person's command with a published port has not been run
and how the working tree is read there is not known.

## The website route: answering from the chat

**Agreed by the owner on 2026-12-20, and built.** The served page needs the
phone to reach this machine, and a person at a terminal to start it. Someone
who is away often has neither, only the chat with the agent. This route needs
nothing but that chat. It stands beside the served page and does not replace
it.

```
the agent                    the phone                         the record
─────────                    ─────────                         ──────────
device link           →      opens the page on the website,
                             reads the request, signs
device answer <code>  ←      gives a code, pasted in the chat
                      →                                        text written again from the record,
                                                               signature checked, answer recorded
```

The address holds the text to sign after the `#`, a part a browser does not
send to the website. The code holds the answer and the phone's proof. The
agent carries both.

| Question                          | The served page (`device approve`, `device listen`) | The website (`device link`, `device answer`)                |
| --------------------------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| Where the page comes from         | lilcaddie on this machine, in the sandbox image     | The project's website                                       |
| Who starts it                     | A person, at a terminal                             | An agent may                                                |
| What it answers                   | A run with no question waiting: approved            | One held decision, approved or rejected; or a run, approved |
| Where it may be used              | Only where the record is kept in the sandbox        | Not tied to the sandbox                                     |
| The phone must reach this machine | Yes                                                 | No                                                          |

**Why the text is written again from the record.** The code comes through an
agent, so nothing in it is believed. It says which answer it is, and the
engine composes the text that answer must have signed from the record as it is
now (`compose` in `packages/core/src/engine/phone.ts`). If the agent gave the
phone anything else, the texts differ and the signature does not hold.
What the phone showed is part of that text and is kept in the event as
`shown`, because a signature over a decision's id alone would not cover what
the person read.

**Why only passkeys made on the website count.** A passkey works only for the
site it was made on. One made on a page this machine serves signs for that
page, which an agent here could change or stand in front of. That is why the
served page needs the sandbox.

**Why an agent may hand the answer in.** `lilcaddie approve` asks who is
running it, because nothing else tells a person from an agent. Here the
phone's proof does. `approve` and `reject` still refuse an agent.

Its limits:

- **The website is trusted.** Whoever can publish it can show one thing and
  have another signed.
- **The words are the agent's.** The page shows what is signed, whole or with
  a mark where it was cut. It cannot say whether it is true.
- **A run can only be approved there.** To refuse one is not to sign.
- **Only a run in a git repository** can be approved there. Without a
  fingerprint of the files the approval would stand for whatever they became.
  A change git does not report is not noticed, as with every approval.
- **The repository's name** is that of its main checkout, and not proof: the
  git files it is read from can be moved. In the sandbox it is
  not known, and the page says so. Outside it the route is refused where
  `LILCADDIE_DB` or `LILCADDIE_ROOT` is set, since the record could then be
  another repository's.
- **A decision that belongs to no run** is answered at the computer: its place
  in the ledger moves with everything any session does.
- **One request, one answer, one hour.** Anything the run records makes its
  addresses useless. While a run is active, that includes the end of the
  agent's turn where the hooks are on, since the gates are judged then and
  the result recorded. So the agent asks once the run is escalated, and that
  address lasts its hour.
- **The page's address is fixed in the code.** A setting would be a file an
  agent can write. Moving the page to another host means enrolling every
  phone again.

Not verified: a real phone; whether a chat app's own browser offers passkeys;
the page as published, which needs a release on `main`.
