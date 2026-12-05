# Answering a run that stopped on a record of its own: a design to agree

**Status: agreed by the owner on 2026-12-05, with the six recommendations
below, and built the same day.** What was built differs from the design
in the places said under [What was built](#what-was-built). A run has been
kept, read, approved and driven on to completion in real containers, with
a shell script as the agent. Settling its record afterwards failed at a
real terminal, was fixed, and then worked there. **Not tried: `abort
--kept`, and any real harness.** It
follows [`parallel-runs.md`](parallel-runs.md), whose fourth decision left
this out: a run with a record of its own (`--own-record`, or
`--from-queue --at-once` above 1) that stops for a person keeps its record
in a Docker volume, and today nothing can read or answer it.

## What it is for

A run driven beside others stops: a phase needs approval, an agent's
question waits, or its attempts are spent. The person is told so, and that
"nothing can answer it yet". The run's work is on a branch and its record
is in the volume `lilcaddie-state-<repository id>-<tag>`. The only thing
they can do is read the branch and start the work again from nothing.

The request: the person can see which runs wait, read one, answer it
(approve, reject, choose, abort), and have it driven on from where it
stopped.

## What happens today, from the code

Traced on 2026-12-05 in this branch. Nothing below was run.

1. **An approval is one transaction in the run's own record.** `approveRun`
   (`packages/core/src/engine/records.ts`) settles the run's waiting
   questions, writes a signed `approval.granted` event, and sets an
   escalated run back to `active` with its attempts at zero. It needs the
   record open for writing and the person's key. Nothing in it could be
   done from outside the record.
2. **An approval is of a working tree.** Its payload carries `tree`, a
   fingerprint of the files where `approve` ran (`approvalPayload`,
   `freshnessFingerprint`). When the gate is next judged, an approval
   whose `tree` is not the tree there does not count: "files have changed
   since" (`packages/core/src/engine/advance.ts`).
3. **A person's commands reach a record in the sandbox by a container of
   their own.** Where the repository keeps its record in the sandbox,
   `approve`, `reject` and `break-glass` run in a container with no
   network, the person's key directory read-only, `LILCADDIE_SANDBOX_HUMAN=1`,
   the repository's volume at `/lilcaddie-state`, and **the person's
   checkout** at `/workspace` (`runInItsSandbox` in `apps/cli/src/cli.ts`,
   `runLilCaddieInSandbox` in `apps/cli/src/commands/sandbox.ts`).
4. **A driver continues a run a person has answered.** `lilcaddie drive`
   with no `--loop` drives the record's run when it is `active`, and
   refuses one that is escalated or paused: "a driver approves nothing and
   resumes nothing" (`runToDrive`, `packages/core/src/project/drive.ts`).
   So once a kept run is approved, the driver needs no change to go on.
5. **A later driving does not start from the run's work.** `runOnCopy`
   copies the checkout's `HEAD` and the work not yet committed
   (`copyRepository`, `packages/core/src/orchestrator/git_copy.ts`). The
   branch the stopped run left is in the copy only if the person merged
   it or checked it out first. `copyRepository` already takes a commit to
   copy instead (`at`); nothing on this path passes it.

Points 2, 3 and 5 together answer the question the earlier design left
open, for the shared record too: a run that stops for approval on a copy
is approved against the person's checkout, not against what the run
wrote, and is then driven on a copy of the checkout. It goes on with its
own work only if the person merged the branch before approving. That is
how it is today; this design does not depend on it and proposes better
for kept runs (see decision 5 for the shared record).

## What must stay true

- **A person answers, and only a person.** Every answer is `assertHuman`
  and, where approvers are enrolled, signed. No new way to approve from an
  agent process, from inside a driven container, or from a queue.
- **The key never meets the agent or the network.** The container that
  signs has no network and no harness, and the key directory is read-only,
  as today.
- **An approval is of what the run wrote.** The tree a person approves is
  the tree the run goes on from, or the approval does not count.
- **A record has one writer at a time.** A kept record is not answered
  while it is being driven, nor driven twice at once.
- **Nothing is answered by accident.** A command says which run, of which
  loop, at which phase, on which branch, before it asks for a passphrase.
- **The repository's own record is not changed** by answering a kept run,
  beyond the `run.imported` note it already gets when the run ends.

## The design

### 1. A kept run is named by its run id, and found by a note on this machine

When `takeOwnRecord` keeps a volume, it also writes a note beside the
bundle, in the person's lilcaddie directory:
`kept/<repository id>-<run id>.json`, holding the volume's name, the run's
id, loop, status and reason as last seen, the branch its work came back
on, and when. The note is parsed when read, never trusted (D1): the
volume and the branch are checked to exist, the run id is asked of the
record itself, and a note with no volume is removed.

A kept run always has a branch. Today a run that committed nothing leaves
none; a kept one would get a branch at the commit it started from, so
there is always a commit to go on from.

The note is a pointer, not the truth: status is always asked of the
record, and the commit is always read from the branch.

### 2. Seeing what waits

`lilcaddie sandbox kept` lists this repository's kept runs: run id, loop,
phase, why it stopped, branch, age, and whether a container has its
record open. It reads only, and an agent may run it. `lilcaddie brief`
and `lilcaddie status` on the host add one line when any are kept ("2
runs wait on records of their own: lilcaddie sandbox kept"), and
`lilcaddie sandbox usage` goes on listing the volumes.

### 3. Reading and answering one: `--kept <run id>`

Six existing commands take `--kept <run id>`: `status`, `brief`,
`approve`, `reject`, `resume` and `abort`. With it, the command runs in a
container of its own that ends with it:

- `/lilcaddie-state` is the kept run's volume;
- `/workspace` is a **new copy of the run's branch at its head commit**,
  read-only, made with `copyRepository(..., {at})` and removed afterwards;
- no network, no home volume, no model keys;
- for `approve` and `reject`: the key directory read-only and
  `LILCADDIE_SANDBOX_HUMAN=1`, exactly as the sandbox's approvals today.

This holds whether the repository keeps its own record on the host or in
the sandbox. Before anything is signed, the command prints the run, loop,
phase, branch and commit, and `git log -p <base>..<branch>` as the way to
read what is being approved.

Because the copy is of the branch, the `tree` in the approval is the
run's own work. The approval binds that commit: if the branch moves
before the run goes on, the approval does not count and the person is
told why, by the rule that exists.

`abort --kept` ends the run, takes its bundle again (now `aborted`),
removes the volume and the note, and leaves the branch.

### 4. Going on: `lilcaddie run --kept <run id>`

Human only, like `lilcaddie run`. It makes a copy of the run's branch at
its head, mounts the kept volume, and starts `lilcaddie drive` with no
`--loop`. What follows is what `runOnCopy` does now:

- the work comes back on the same branch, moved forward (a fast-forward
  only; if the branch has moved since the copy was made, it comes back as
  `<branch>-2` and says so);
- the bundle is taken again and kept;
- a run that completes has its volume and note removed, and is noted in
  the repository's record as `run.imported`;
- a run that stops again stays kept, with its note brought up to date.

It refuses a run that is not `active` (answer it first), a volume a
container has open, and a `--loop`.

### 5. Work from the queue

A piece whose run is kept is given back to the queue today, so the next
driving would start it again from nothing while its first run still
waits. Instead: the piece is given back with a note naming the kept run,
and `--from-queue` passes over a piece that has a kept run, saying so.
When `run --kept` completes that run, the piece is marked done on the
run's bundle (`finishWorkOnBundle`, as now). `abort --kept` clears the
way for the piece to be driven afresh.

### 6. Clearing

`lilcaddie sandbox clear` today removes a run's record once it is old. A
record whose run waits for a person is a question, not litter: `clear`
would keep kept runs that are still live unless `--kept` is given, and
say how many it kept.

## What it does not do

- **No answering from the dashboard or a device in the first build.** The
  dashboard lists kept runs with the command to copy. Buttons there, and
  `device approve --kept`, follow the guards already agreed for those and
  are a build of their own.
- **No merging of a kept record into the repository's.** A record holds
  one live run; the kept run stays in its volume until it ends, and
  arrives as a bundle.
- **No memory carried across.** A kept run still sees no notes from
  earlier sessions and leaves none, as agreed for `--own-record`.
- **No answering several at once.** One `--kept` names one run.
- **No change to the `events` table, and no new dependency.**

## The decisions

1. **How a kept run is addressed.** `--kept <run id>` on the existing
   commands, or a family of its own (`lilcaddie kept approve <run id>`).
   _Recommended: the option._ The person already knows `approve`; the
   option makes it explicit that the answer goes somewhere else.
2. **Where the link from run to branch is kept.** A note file in the
   person's directory, a label on the Docker volume, or an event written
   into the run's own ledger. _Recommended: the note file._ A label
   cannot be changed after the volume is made, and an event written from
   the host into the run's ledger is a new event kind for something the
   branch itself already says.
3. **What `/workspace` is when answering.** A copy of the run's branch
   (the approval is of the run's work), or the person's checkout as the
   sandbox's approvals have it today. _Recommended: the run's branch._ It
   is the point of the design.
4. **Whether `sandbox clear` keeps live kept runs.** Keep them unless
   `--kept` is given, or remove them once old as now. _Recommended: keep
   them._
5. **Whether the shared record gets the same treatment.** A run on the
   repository's record that stops on a copy has the same gap (approved
   against the checkout, driven on from the checkout). It could be given
   the branch-and-commit rule too. _Recommended: not in this build_; say
   it in the guide as it is, and take it up once kept runs have shown the
   rule works.
6. **A queue piece with a kept run.** Passed over until the run is
   answered or aborted, or given back and driven afresh as now.
   _Recommended: passed over._

## What has to be checked first

Not traced or not tried; each could change the design.

- **Whether the fingerprint of two copies of one commit is the same.**
  The design rests on it: the copy made to approve and the copy made to
  go on must fingerprint alike in the container. Both are made by one
  function on one machine, but line endings on Windows and files the
  copy leaves out have not been looked at. To be tried in real
  containers before anything else is built.
- **Which definitions judge a kept run.** The copy of the run's branch
  carries the branch's `.lilcaddie/`, and its approvers file, which the
  agent could have changed. A run pins what judges it and stops on drift
  until a person runs `repin` (`packages/core/src/engine/runs.ts`);
  whether the approvers file is among the pins, and whether `repin` needs
  `--kept` as a seventh command, was not traced. If the approvers are not
  pinned, the answering container must take them from the person's
  checkout instead.
- **What stops a process in a driven container from setting
  `LILCADDIE_SANDBOX_HUMAN` itself.** This design adds no new opening,
  but it relies on the existing answer, which was read in
  `docs/ARCHITECTURE.md` §9 and not traced in code.
- **Moving a branch forward from a copy.** `takeBranch` refuses a branch
  that already exists; fetching onto an existing branch as a fast-forward
  is new and was not written or tried.
- **What a queue piece can carry.** Whether a released piece can hold a
  note that `--from-queue` reads to pass over it, without a change to the
  work table, was not looked at.
- **A real harness.** No harness has been driven on a record of its own,
  let alone stopped and gone on; Claude Code's login in the sandbox is
  still missing.

## What was built

Everything under [The design](#the-design), with these differences and
additions.

1. **Seven commands take `--kept`, not six.** `repin` is the seventh: what
   judges a run is pinned when it starts, the approvers file among it
   (`currentPins`, `packages/core/src/engine/context.ts`), so a branch that
   changes the approvers stops the run until a person accepts the change.
2. **The driver judges before it starts an agent.** Traced after the
   design was written: `lilcaddie drive` started an agent's round before
   it judged the gates, so on a run taken up after an approval the agent
   could change the files the approval was of. `driveRun` now judges a run
   it takes up at a phase that asks for approval first. It looks ahead as
   it already did between phases, so no attempt is spent where the gate
   does not pass. This holds for the repository's own record too, and
   needs the sandbox image built again (`lilcaddie sandbox build`) to be in
   the container.
3. **A run that ended without completing no longer keeps its record.** Its
   bundle holds everything the record did, so the volume of a failed or
   aborted run is removed as a completed one's is. Only a run that is
   still live is kept.
4. **`sandbox kept` shows where a run stood when it was last seen**, from
   the note, and whether something has its record open now. It does not
   start a container for each run; `status --kept` asks the record.
5. **A run is noted in the repository's record once, when it ends**, not
   each time it stops.
6. **`sandbox clear` keeps every repository's waiting records**, not only
   this one's (`keptVolumes`).
7. **The host asks a record where its run stands with none of the run's
   own options.** Found when the owner drove a kept run on at a real
   terminal: the question, and the taking of the bundle, were made from
   the run's options, `--tty` among them, and Docker refuses a terminal
   when the answer is collected. The run had completed and its record was
   left as if it had not. They now take only which record
   (`recordOnly`, `packages/harness/src/sandbox.ts`), and a question that
   fails says why. This was wrong for `--own-record` and `--at-once` at a
   terminal too, since they were built.
8. **Not built:** the line in `lilcaddie status` and `lilcaddie brief`
   saying that runs wait elsewhere, and the dashboard's list. Decision 5
   stands: the repository's own record is approved against the checkout
   as before.

What was checked first, and how each came out:

- **Two copies of one commit give one fingerprint.** Tried in real
  containers on Windows, with a file of each line ending: the same. The
  copy is cloned with `core.autocrlf=false`, which is why.
- **The approvers are pinned.** Read in the code; see 1.
- **A process in a driven container that sets `LILCADDIE_SANDBOX_HUMAN`
  itself** is still not traced. Nothing here adds to it.
- **Moving a branch forward** is `advanceBranch`
  (`packages/core/src/orchestrator/git_copy.ts`), tested against real git:
  it refuses a branch that is no longer at the commit the copy was made
  from, and the work then comes back beside it.
- **A queue piece needs to carry nothing.** The note names the piece, and
  `driveQueue` is told which pieces have a kept run.
- **A real harness** has still not been driven on a record of its own.

Tried in real containers (Docker Desktop on Windows, a throwaway
repository, a shell script as the agent, a loop of work, an approval, and
more work): the run stopped at the approval; its bundle, its record and a
branch with its commit were kept and the note written; `sandbox kept`
listed it; `status --kept` read it from its own record with a copy of its
branch, and the copy was removed afterwards. An agent may not run
`approve --kept`, `run --kept` or `abort --kept`, and is refused.

The owner then typed them, the same day. `approve --kept` approved the
run on its own record. `run --kept`, with the image built again from this
code, judged the run before any agent was started: it completed in no
rounds and its branch was unchanged, which shows that the tree the
approval carried was the tree of the driver's copy. Then the record was
not settled, as 7 above says: the note still called the run active and
its volume stayed. With the fix, the owner typed `run --kept` for it
again: the driver refused, there being no active run, and the host then
kept the bundle (completed, 23 events), noted the run in the repository's
record as `run.imported`, and removed the volume and the note; `sandbox
kept` listed nothing. The refusal's hint there, to name a loop, did not
fit a kept run; the driver now says of a run that has ended that it has
(`runToDrive`), which is tested and has not been seen at a terminal. Still
not tried: `abort --kept` on a live run, and a kept run that does more
work after its approval.
