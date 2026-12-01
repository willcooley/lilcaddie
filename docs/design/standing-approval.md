# An approval page that is there when you are not: a design to agree

**Status: agreed by the owner on 2026-11-30 and built the same day.** It
extends `device-approval.md`. Two parts of the design were left out, said
under [What was built](#what-was-built). It has not been used with a real
phone, or run in a container.

## What it is for

A phone can approve a run by its passkey (`lilcaddie device approve`). The
command serves one page, for one answer, for ten minutes, and it is started
at a terminal on the machine. So approving from a phone still begins with
an SSH app: open a terminal, type the command, then open the page.

The request: a notice arrives, the person taps it, sees what is waiting,
and approves with the phone's own lock. No terminal.

## What must stay true

The three things `device-approval.md` holds to, unchanged:

1. An agent cannot approve.
2. An approval says what was approved, and is bound to the run, the phase,
   the working tree and the place in the ledger.
3. A project that has not asked for this is unchanged.

And one that this design is about:

4. **A person chose, at a terminal, that approvals may be asked for while
   they are away, and for how long.** A page that is always there is a
   standing way in. It is opened deliberately and it closes by itself.

## The design

`lilcaddie device listen [--host <name>] [--hours <n>]`, human-only, refused
inside an agent's process, and refused unless the repository keeps its
record in the sandbox, exactly as `device approve` is:

1. Serves the approval page until stopped, or for `--hours` (8 unless told,
   24 at most). It is the same small server as `device approve`, started
   in the image, not the viewer.
2. Each time the page is opened it shows what waits **now**: the run, the
   phase, the goal, each check and how it came out. If nothing waits, it
   says so and offers nothing to sign.
3. A challenge is made when the page is opened, from the ledger as it then
   stands, and is good for one answer and for five minutes. Anything
   recorded in between, or a file changed, and nothing is approved: the
   check `device approve` already makes.
4. One approval per opening. To approve a second run the person opens the
   page again and reads it again.
5. A notice of `waiting` links to this page when it is listening
   (`"approve"` in `notify.json`, an address of the person's, as `viewer`
   is). The link carries nothing of the run.

What does not change: a run with questions waiting is approved at a
terminal, since a device signs one thing; rejecting, aborting and
`lilcaddie trust` stay at a terminal.

## What it does not prove

Everything `device-approval.md` says under this heading holds here, and one
thing is worse:

- **The window is longer.** `device approve` is open for ten minutes while
  the person is at the keyboard. This is open for hours while they are not.
  An agent on the machine that can stand between the phone and the
  container has that long to try. So this is for a person whose agents run
  in the sandbox (`lilcaddie run`), and the command says so each time it
  starts. It is not refused where an agent also runs on the host, because
  lilcaddie cannot tell; that is the person's to know.

## The decisions

1. **Whether to build it at all.** The alternative that needs no new code:
   keep an SSH app on the phone, and `device approve` as it is.
   **Recommended: build it**, behind the same sandbox requirement, because
   without it "approve from the phone" is true only on paper.
2. **How long it may listen.** **Recommended: 8 hours unless told, 24 at
   most, no "until stopped".** A person who wants a week runs it each
   morning, which is the deliberate act the fourth rule asks for.
3. **Whether it also accepts proposed work.** `work accept` is the other
   thing a person away has to do (`away-queue.md`). A device could sign
   "accept w_1": one piece, its goal shown on the page, bound to the
   ledger's place as an approval is. **Recommended: yes, as a second kind
   of answer on the same page, built after the first.** It needs
   `work.accepted` to carry a signature, which is a new field on an event's
   payload and no change to the `events` table.
4. **A count of approvals per listening.** **Recommended: at most 12**, in
   line with `MAX_DRIVE_WAITS` and the other bounds: a page that has
   approved twelve runs has done a day's work, and something that loops is
   stopped.

## What was built

`lilcaddie device listen [--device <name>] [--hours <n>] [--host <name>]...`
(a `listen` task of the device server, `packages/core/src/device/server.ts`).
Human-only, refused in an agent's process, and handed to the lilcaddie in the
sandbox as `device approve` is. Eight hours unless told, twenty-four at
most; what a page shows may be signed for five minutes; one run for each
opening; twelve runs, and then it closes. The browser keeps the page's key
for as long as the page stays, so the address without the key opens it
again.

Decisions 1, 2 and 4, as recommended.

Left out:

- **The link in a notice** (step 5 of the design). A notice carries no key,
  and a page that is not listening is a dead link, which a notice cannot
  know. The person saves the page's address on the phone when they start
  it. A `waiting` notice still links to the run in the viewer.
- **Accepting proposed work with the device** (decision 3). It needs
  `work.accepted` to carry a signature and the queue to check it, which is
  a second design. Work is still accepted at a terminal.
- **The checks on the page.** It shows the run, the phase and the goal, as
  `device approve` does, and not how each check came out; the viewer's
  Inbox shows those.

Not tried: a real phone, a real passkey, or the page served from a
container, where Ctrl+C has to reach the lilcaddie inside it. The tests use a
passkey made in software, through the real server.
