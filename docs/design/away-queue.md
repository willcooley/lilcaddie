# Driving the queue while you are away: a design to agree

**Status: agreed by the owner on 2026-11-30 and built the same day, with
the three recommendations below.** What was built differs from the design
in two places, said under [What was built](#what-was-built). One piece has
been driven in a real container.

## What it is for

Today a person away from the machine can start work in two ways, and
neither is the one they want:

- **Through a harness's remote session.** The session is an agent's
  process. It can start a run and work on it on the person's own machine,
  with whatever that harness may touch there. It cannot start
  `lilcaddie run`, which is human-only, so it cannot put the work in the
  sandbox.
- **Through an SSH app,** typing `lilcaddie run --loop … --goal …` at a
  terminal on the machine. That works, and is a long line on a phone
  keyboard for each piece of work.

The request: before leaving, start one thing at a terminal. From the phone,
say what should be done. The work is done in the sandbox, one piece after
another, and each comes back as a branch.

## What must stay true

1. **An agent does not decide what is worked on unattended.** Work an agent
   files is a proposal until a person accepts it (`lilcaddie work accept`,
   human-only). That rule is the gate here, and it does not move.
2. **Unattended work happens only in the sandbox, on a copy.** As with
   `lilcaddie run`.
3. **Nothing is approved by the driver.** A run that reaches an approval
   stops there, as it does now.
4. **It is bounded.** A number of pieces, a number of rounds each, and the
   policy's token budget.

## The design

`lilcaddie run --from-queue [--pieces <n>]`, human-only, on the host:

1. Takes the oldest piece of work that is **ready** (accepted by a person,
   unclaimed, nothing it depends on undone), and claims it for the driver.
2. Starts the sandbox on a copy, as `lilcaddie run --loop <the piece's loop>
--goal <the piece's goal>` does now, and drives it.
3. When the driving ends: completed, and the work comes back as a branch
   named for the piece, with its run bundle (`work done --bundle`), so the
   host's record says it was done and by which run. Anything else, and the
   claim is released with a note saying how it ended, and the piece is not
   tried again in this driving.
4. Takes the next, until `--pieces` are done (3 unless told, 12 at most) or
   nothing is ready. Then, if `lilcaddie away` is what started it, it looks
   again every few minutes: work accepted later is taken later.

From the phone the person then does two things, both of which exist:

- **Says what to do:** in a remote session, "file this as work". The
  session calls `work_propose`.
- **Accepts it:** `lilcaddie work accept <id>` in an SSH app, or, once
  `docs/design/standing-approval.md` is agreed and built, with the phone's
  passkey.

## What it does not do

- It does not accept work. A queue with nothing accepted is a driver with
  nothing to do, and it says so.
- It does not merge. Each piece is a branch for a person to look at.
- It does not run two pieces at once. One sandbox, one copy, one run.

## The decisions

1. **Which loop a piece runs.** A piece of work has a goal; whether it
   names a loop is to be checked in `packages/core/src/work` before this is
   built. If it does not: `--loop <name>` on the driving, one loop for
   every piece (**recommended**, with `quick` as the usual choice, since
   its `change-size` gate stops a piece that turns out not to be small), or
   a `loop` field on the piece, which is a change to `work.*` events.
2. **Where the claim is recorded.** The driver runs on a copy with a record
   of its own. The claim and the completion have to be written to the
   host's record, by the host's `lilcaddie run`, not by anything in the
   container. **Recommended: the host writes both**, from the driving's
   exit and the bundle it brings back; the container is told nothing of
   the queue.
3. **Whether `lilcaddie away` starts it.** `away` is not human-only today: it
   only looks and tells. Starting a driver makes it a command that starts
   unattended work. **Recommended: keep them apart.** `lilcaddie away` stays
   as it is, and `lilcaddie run --from-queue` is typed beside it, in a second
   terminal.

## What has to be checked first

- That a goal an agent proposed and a person accepted is safe to hand to an
  unattended agent as its instruction. The person read it when they
  accepted it (`work accept` says to). It is still text a session wrote,
  and the driver's prompt must present it as the work's goal and not as
  lilcaddie's own words, as a status already does.
- That a bundle from a sandbox copy imports into the host's record. Bundles
  have been exported and imported in tests; none has come from a container.

## What was built

`lilcaddie run --from-queue [--pieces <n>] [--loop <name>]`
(`packages/core/src/project/queue_drive.ts`, and `runFromQueue` in
`apps/cli/src/commands/sandbox.ts`). The oldest ready piece is claimed for
a day, driven on a copy with its own loop and goal, and comes back on the
branch `sandbox/<work id>`. Three pieces unless told, twelve at most, each
piece once.

The three decisions, as recommended: `--loop` is the loop for a piece that
names none, and a piece with neither is left; the host writes the claim and
the outcome, and the container is told nothing of the queue; `lilcaddie away`
does not start it.

Where it differs from the design:

- **No bundle comes back.** A piece whose driving ends in a completed run
  is marked done by the person whose command this is, on that driving's
  exit code, with a note naming the branch. Bringing the run's bundle out
  of the container, so that the host's record holds the run itself, is not
  built. The record of the run stays in the sandbox's own volume.
- **A piece that waits on one this driving completed is not taken.** Its
  work is on a branch and not in the copy the next piece would be driven
  on. It is ready, and is taken by a later driving, by which time a person
  has merged the branch or has not: nothing checks which.

Also not built: looking again every few minutes for work accepted later.
One driving takes what is ready and ends.

Tried once for real, on 2026-11-30, by the owner: one accepted piece in a
throwaway repository, a one-phase loop, Claude Code in a container on
Windows. It was claimed, driven for one round, came back on
`sandbox/<work id>` with its change, and was marked done.

Not tried in a real container: more than one piece in a driving, a piece
whose run does not complete, or another harness. The tests cover those
with a stand-in for the sandbox, and once through the command with a
container program that does not exist, which gives the piece back.
