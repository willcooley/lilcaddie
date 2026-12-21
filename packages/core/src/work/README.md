# work

The queue that stands before runs: pieces of work waiting to be done, what
each waits on, and who has taken which. A run is one piece of work in one
checkout; the queue is how several are lined up and handed out.

`work.ts` holds everything: the input schema, the changes (`addWork`,
`acceptWork`, `claimWork`, `releaseWork`, `closeWork`) and the reads
(`listWork`, `getWork`). The engine (`../engine/engine.ts`) decides who is
asking and calls them.

`checkout.ts` is a second, smaller claim: which session may write this
checkout's files, where the project sets `checkout.oneWriter`. One row at
most (`checkout_claims`), changed with its `checkout.*` event; a hook takes
or keeps it for a session about to write (`claimCheckout`), anything the
holder does keeps it (`keepCheckout`, from the post-tool hook), and only a
person ends another's (`releaseCheckout`). It is a lease: 30 minutes in
which its holder does nothing and it is nobody's.

`reservations.ts` is the finer claim, for agents working side by side in
one checkout: globs an agent has reserved (`file_reservations`), changed
with their `files.*` events. `reserveFiles` takes or keeps them for an
agent name, for an hour unless told, and refuses a glob that overlaps
another agent's however the two are written (`globsOverlap` in
`@lilcaddie/shared` decides whether one path could match both);
`reservedByOther` is what a pre-tool hook asks before a write, and answers
with the earliest live reservation that covers the path when it is
another's; `releaseFiles` ends an agent's own, or anyone's for a person. A
glob must be inside the repository, and a record holds 200 at most.

## A piece of work

```
proposed ──accept (a person)──► open ──claim──► claimed ──done──► done
                                  ▲               │
                                  └──release──────┘      drop (a person) ► dropped
```

| Status     | Means                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------ |
| `proposed` | Filed by an agent, or taken in from an issue. Nobody can take it until a person accepts it |
| `open`     | May be taken, once everything it waits on is done (`ready`)                                |
| `claimed`  | Someone holds it, until they release it or the claim runs out                              |
| `done`     | Finished                                                                                   |
| `dropped`  | A person decided it will not be done                                                       |

Each change is one `work.*` event and the row's change in one transaction.
Nothing is deleted. A row's `event_seq` is that of its `work.added` event,
which is what `conformance` checks the table against.

## Where a piece came from

A piece is `local`, filed on this machine, or `github`: a **linked piece**,
taken in from an issue. A linked piece keeps the issue's name
(`external`, as `owner/name#number`, in lower case, since GitHub reads
an owner and a name without regard to case) and the hash of the issue's title and
body as taken in (`seen_hash`); the `work.added` event carries the same.
`workLinkSchema` is the shape a link is checked by, and `workAddedSchema`
the shape the event is read by: an event from before has no source and
reads as local.

- **Only the engine adds a linked piece.** `Engine.addLinkedWork` is the one
  way in. No command and no MCP tool calls it, and `workInputSchema`, which
  `work add` and `work_propose` parse, takes no issue name; the board's sync
  will be its first caller.
- **A linked piece is always proposed.** An issue's text can be anyone's, so
  a person accepts it like any work an agent filed.
- **One issue has one piece.** `addWork` refuses a second, naming the piece
  that has it, and a unique index on `external` refuses any other writer the same
  name. The index compares the name as written, so it is `addWork` that
  keeps names in lower case; a row that differs from its event is what
  `conformance` reports.

`work.synced` is the event for a linked piece looked at again and its issue
found changed, closed or reopened (`workSyncedSchema`). Nothing writes it
yet. `conformance` checks each piece's three columns against its
`work.added` event.

## Rules

- **A goal is what the next session is told to do.** Work filed through an
  agent's interface (`mcp:`, `hook:`) or from a process a harness started is
  `proposed`. Only a person accepts it (`Engine.acceptWork` calls
  `assertHuman`; the command is human-only).
- **A claim is a lease.** It is taken by compare-and-swap on the row's
  `version`, names its holder and when it runs out, and lasts at most a day.
  A claim that has run out is no claim: `listWork` shows the work as open,
  and the next claim records that the old one ended. The holder claims again
  to keep it.
- **A claim is held by an agent, not only by a name.** A claim records the
  agent that took it (`claimed_agent`, null for a person or the driver) and
  when it first took it (`claimed_at`). Another agent cannot claim it again
  under the same name, release it or close it, and a claim made before
  these were kept is matched on its name alone.
- **Work waits only on work filed before it,** so the queue can hold no
  cycle. Dependencies are fixed when work is filed.
- **Closing rests on something.** An agent may mark work done by naming a
  run of this store that completed, under a live claim of its own, where
  the run started after it claimed the work and has marked no other work
  done: a run cannot be borrowed from earlier or spent twice, and proposed
  work is never an agent's to close. A bundle an enrolled person signed
  stands in for the claim, but not over another agent's. Without a run
  (the work was done in another checkout, whose record is its own), and for
  dropping work, a person decides.
- **Bounded.** At most `MAX_CLAIMED` pieces are claimed at once, or what
  `work.maxClaimed` in `config.json` says (1 to 64); a goal, a
  note and a holder's name are cut to a length; a goal and a note pass
  through `withoutSecrets`.

## What it does not do

It starts no run. `Engine.startWork` (human-only) claims a piece and makes
its git worktree with `addWorktree` in `../orchestrator/worktree.ts`: one
of the three git commands lilcaddie runs that write, never sent to a runner, with the
repository's hooks and filters off. An agent claims with `claimWork` and
makes its own worktree.

A run done in a worktree is in that worktree's record. It comes back as a
bundle (`../engine/bundle.ts`): `Engine.finishWorkOnBundle` closes work on
one that holds and whose run completed, taking the bundle in and closing the
work in one transaction, and lets an agent do so only when the bundle
carries a signature of an approver this project enrolls.
`Engine.takeDrivenBundle`, for the queue's driver, where nobody looked,
closes work only on a signed bundle and otherwise takes it in and leaves the
work for a person.

A worktree does not ask for `lilcaddie trust` again while its definitions are
exactly those of a repository the person trusts, and that repository's own
git lists it (`vouchedFor` in `../project/trust.ts`).
