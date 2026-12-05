# Driven runs beside each other in the sandbox: a design to agree

**Since built:** answering a run that stopped on a record of its own, which
decision 4 below left out; see
[`answering-a-kept-record.md`](answering-a-kept-record.md).

**Status: agreed by the owner on 2026-12-05, with the five
recommendations below, and built the same day.** What was built differs
from the design in three places, said under [What was built](#what-was-built).
Two runs have gone at once in real containers.

## What it is for

A person can drive one run of a repository in the sandbox at a time.
`lilcaddie run --from-queue` takes accepted work one piece after another,
and a second `lilcaddie run` typed beside the first is refused.

The request: several driven runs of one repository going at once, each in
a container of its own, each coming back as a branch.

## What stops it today

Tried in real containers on 2026-12-05 (Docker Desktop on Windows, a
throwaway repository, a one-phase loop, a 45-second shell script standing
in for the agent, two `sandbox run -- lilcaddie drive --loop slow` started
15 seconds apart):

- The first run completed and came back as a branch with one commit.
- The second was given a copy of its own and then ended with exit 1:
  "Nothing was started: run … (slow) is active, and a driver ends no run to
  begin another." It committed nothing.

The cause, from the code:

1. **A record holds one live run.** Every run sits on the cursor `main`,
   and `beginRun` refuses a second live one (`E_RUN_LIVE`,
   `packages/core/src/engine/runs.ts`).
2. **Every copy of a repository has the same record.** A run on a copy
   mounts the volume `lilcaddie-state-<repository id>`, named for the
   repository and not for the copy (`recordOf` in `runOnCopy`,
   `apps/cli/src/commands/sandbox.ts`; `sandboxStateVolume` in
   `packages/harness/src/sandbox.ts`).
3. **The queue is driven in a line.** `driveQueue` waits for each piece
   before it takes the next (`packages/core/src/project/queue_drive.ts`).

Not tried: a second run started without `--loop`. From the code
(`runToDrive`, `packages/core/src/project/drive.ts`) it would take the
first run as its own and drive it from another copy.

## What must stay true

1. **One run to a record.** The engine and the `events` table are not
   changed. A copy is to the sandbox what a worktree is to the person's
   machine: a checkout with a record of its own.
2. **Unattended work happens only in the sandbox, on a copy.**
3. **Nothing is approved by the driver.** A run that reaches an approval
   stops there, and a person can still find it.
4. **It is bounded.** A number of runs at once, on top of the rounds, the
   pieces and the token budget there are now.
5. **A run typed alone behaves as it does today,** unless the person asks
   otherwise.

## The design

**A record of its own for a run.** `lilcaddie sandbox run --own-record`
(and so `lilcaddie run --own-record`) gives the copy a new, empty record
in a Docker volume named for the run, `lilcaddie-run-state-<repository
id>-<run's stamp>`, in place of the repository's. No other container
mounts it, so a run cannot read or write another run's record.

**What comes back.** The branch, as now. And the run's bundle: when the
driving ends, a last container without a network writes `lilcaddie bundle
export` into the copy, the host reads that file as data, checks it with
`verifyBundle`, and records it with `importBundle` (one `run.imported`
event, a kind the ledger already has). This is the bundle
`docs/design/away-queue.md` designed and did not build.

**When the record is removed.** A run that completed and whose bundle
held: its volume is removed with its copy. Any other ending (it waits on a
person, it failed, its rounds were spent): the volume is kept and the host
names it, with the run's branch.

**Several at once.** `lilcaddie run --from-queue --at-once <n>`, 1 unless
told and 4 at most. Up to `n` pieces are driven at the same time, each
with `--own-record`. The host still writes every claim and every outcome,
one after another, in its own record. A piece that waits on another is
not taken while that one is being driven, as now.

**Names.** A copy's folder and a run's container are named by the time to
the millisecond. Runs started together by one command also carry the
piece's id, so two cannot be given the same name.

**What it takes on disk.** `lilcaddie sandbox usage` and `sandbox clear`
learn the new volume's name, list a kept record with its repository and
age, and remove one by age as they do a run's other leftovers.

## What it does not do

- **It does not put several sessions in one container.** Each run has its
  own, with its own limits, idle watch and log.
- **It does not let one record hold several live runs** (a cursor for each
  run). That keeps one record and one page for everything, and means every
  status, hook and tool has to be told which run it is for. It is a larger
  change and is left for later.
- **It does not share memory with the run.** A record of its own starts
  empty: no notes from earlier sessions, no decisions, no code map but
  what the run builds. What the run learns is in its bundle's events and
  goes no further.
- **It does not change runs in place,** or runs beside each other on the
  person's machine (`lilcaddie start --worktree`).
- **It does not merge.** `lilcaddie land` judges the branches together
  afterwards.

## The decisions

1. **A volume for each run, or a file for each run in the repository's
   volume.** A file keeps one volume to a repository and leaves the disk
   commands alone, but every run's container then mounts every other
   run's record and the repository's own. **Recommended: a volume for
   each run.**
2. **Whether every run on a copy gets a record of its own.** It would make
   two typed runs work with no flag. It would also take the repository's
   memory away from every driven run and change what `lilcaddie sandbox
on` then shows. **Recommended: only where asked for** (`--own-record`,
   and `--at-once` above 1).
3. **What a record of its own starts with.** Empty, or a copy of the
   repository's record. A copy brings the memory along, and with it the
   repository's live run, which is the refusal this design removes; it
   would have to be taken only from a record with no live run.
   **Recommended: empty**, and say so when the run starts.
4. **A run that stops for a person.** Every flow that ships ends in a
   person's approval, so a driven run of one ends waiting. Today the host
   says to switch the repository's record to the sandbox and answer there
   (`sayWaiting`); with a record of its own that reaches nothing.
   **Recommended for a first build: keep the record and the branch, name
   both, give the piece back to the queue, and finish nothing.** Answering
   a kept record (`lilcaddie approve` against a named record, in a
   container of its own with the key read-only, as approvals in the
   sandbox are given now) is a second build with a design of its own,
   because it changes where a person's approval can be given.
5. **How many at once.** Each container may use 4 GB of memory and has its
   own process limit, so four may use 16 GB. **Recommended: 4 at most, 1
   unless told.**

## What has to be checked first

- **How a run that stopped for approval on a copy is finished today.**
  Its copy is removed when the sandbox ends and its work is on a branch;
  whether a later driving picks it up with that work was not traced for
  this design. Decision 4 rests on it.
- **Several harnesses on one login.** Every container mounts the same home
  volume. Whether two Claude Code sessions can use one login's files at
  once has not been tried; the trial above used a shell script and
  `--home none`.
- **That a bundle from a container imports on the host.** Bundles have
  been exported and imported in tests only.
- **A usage limit.** Runs at once reach a subscription's limit sooner, and
  every one of them then ends its round with an error together.

## Found on the way

`lilcaddie sandbox run -- lilcaddie drive -- sh -c "sleep 40; …"` loses
the quoting of the stand-in command: the first attempt at the trial ended
each round in 40 ms. `lilcaddie tune replay` had the same fault and takes
`--command-file`; `drive` does not.

## What was built

`--own-record` on `lilcaddie sandbox run` and `lilcaddie run`, and
`lilcaddie run --from-queue --at-once <n>`
(`sandboxRunStateVolume` and `keepSandboxBundle` in
`packages/harness/src/sandbox.ts`; `takeOwnRecord` and `runOnCopy` in
`apps/cli/src/commands/sandbox.ts`; the pool in
`packages/core/src/project/queue_drive.ts`; the volumes in
`packages/harness/src/sandbox_disk.ts`). The five decisions are as
recommended.

Where it differs from the design:

- **The volume's name.** `lilcaddie-state-<repository id>-<the run's
tag>`, not `lilcaddie-run-state-…`: it begins as the repository's record
  does, so the code that reads Docker's list finds its repository the
  same way.
- **How the bundle comes out.** The last container prints it and the host
  reads what was printed; nothing is written into the copy. The image
  needed no new command for it.
- **Where the bundle is kept.** In the person's own lilcaddie directory
  (`bundles/`, the newest fifty to a repository), as a run's log is, and
  as one `run.imported` event in the repository's record. Where the
  repository keeps its record in the sandbox, the event is not written.

Also built: `--own-record` without `--loop` or `--from-queue` is refused,
since an empty record has no run to drive.

Tried for real on 2026-12-05 (Docker Desktop on Windows, the throwaway
repository of the first trial, the same 45-second script as the agent):

- Two `sandbox run --own-record -- lilcaddie drive --loop slow` started 15
  seconds apart. Both containers were up together, each on a volume of its
  own; both runs completed; each came back as a branch with one commit,
  its bundle kept and noted in the repository's record; both volumes were
  removed.
- A third whose gate did not pass: its bundle came back as `active`, its
  volume was kept and named, and `sandbox usage` listed it as the record
  of one run.

Not tried: `lilcaddie run --from-queue --at-once`, which only a person may
type; a harness; `sandbox clear` removing an old record of a run from a
real Docker; and everything under "What has to be checked first", none of
which was checked.
