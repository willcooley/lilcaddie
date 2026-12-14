# A board a team shares: a design to agree

**Status: proposed on 2026-12-13 and agreed by the owner the same day,
with the recommended answer to each of the four decisions below, the
three-column migration, and lilcaddie starting `gh` itself in later
steps.** Step 1, the link, is built; steps 2 to 6 are not. What was built,
and where it differs from the design, is under
[What was built](#what-was-built). The design was written from reading the
code at commit `54a5c36`; nothing in it was run before it was agreed, and
nothing that reads GitHub has been run since.

## What it is for

The queue (`lilcaddie work`) lines work up for the agents of one person on
one machine: it is rows in that checkout's own SQLite file, which git
ignores. A second person on a second machine sees none of it. Two people
on one repository can today file the same work twice, and neither's agents
can see what the other's have taken.

The request: one list of work that every teammate's agents take from,
whichever harness each of them uses, with nothing to host. A teammate who
has not installed lilcaddie should still be able to see the list and file
work on it.

The proposal is to keep that list where the team already keeps one: the
repository's GitHub issues. An issue with a label is a piece of work. Each
machine's queue stays as it is and holds a copy of the pieces it has taken
in.

## What exists, and is kept

- A piece of work goes `proposed → open → claimed → done`, or is dropped.
  Each change is one `work.*` event and the row's change in one
  transaction (`packages/core/src/work/work.ts`).
- Work an agent files is `proposed` until a person accepts it
  (`work accept`, human-only).
- A claim is a lease: four hours unless told, a day at most, taken by
  compare-and-swap on the row's `version`.
- `lilcaddie run --from-queue` drives accepted work in the sandbox and
  brings each piece back as a branch.
- A run's record can be kept under `refs/lilcaddie/runs/<run-id>` and
  checked with `lilcaddie bundle check`.
- The pull request gates run GitHub's `gh` through commands in the loop
  file. lilcaddie holds no credential.

## What must stay true

1. **An agent does not decide what is worked on.** Today that is the rule
   that an agent proposes and a person accepts. A board must not become a
   way round it.
2. **An issue's text is data.** It is written by anyone who can open an
   issue, and on a public repository that is anyone. It becomes the goal a
   session is told to work on, so it is treated as a goal an agent
   proposed: redacted, bounded, shown as the work's goal and never as
   lilcaddie's own words.
3. **lilcaddie holds no credential.** It asks `gh`, which holds the
   person's own login.
4. **The machine's record stays the record.** The board says what there is
   to do and who has taken it. What was done, and whether its gates
   passed, is in the ledger and in the run's record, as now.
5. **Nothing of the work is published unasked.** A comment lilcaddie
   writes on an issue is read by everyone who can read the repository.
6. **A board that cannot be reached stops nothing.** The local queue goes
   on working; what could not be read or written is said (D12: this part
   fails open).

## The design

### A piece of work names where it came from

`work_items` gains three columns, through `schema.ts` and `db:generate`:

| Column     | Holds                                                              |
| ---------- | ------------------------------------------------------------------ |
| `source`   | `local` or `github`, from one `as const` tuple                     |
| `external` | For `github`, the issue as `owner/name#number`; null for `local`   |
| `seenHash` | The hash of the issue's title and body as they stood when taken in |

`work.added` carries the same three in its payload. One new event kind,
`work.synced`, records that a piece was looked at again and what was found
(the issue closed, reopened, or its text changed). No column of `events`
changes; `EVENT_KINDS` gains one member.

### Taking issues in

`lilcaddie work sync`, with `work.board` set in `.lilcaddie/config.json`:

```json
{"work": {"board": {"provider": "github", "label": "lilcaddie"}}}
```

1. Asks `gh` for the open issues that carry the label: number, title,
   body, labels, assignees, when each was changed. At most 100 an asking,
   with a timeout (D10).
2. For each issue that no piece of work names, adds one, with the title
   and the body as its goal, through `withoutSecrets` and cut to the
   length a goal may have. It lands as **`proposed`** (decision 1).
3. For each piece that names an issue, compares `seenHash`. Where the
   text has changed, the piece keeps the goal it was accepted with, and
   one `work.synced` event says the issue has changed since. Nothing
   rewrites a goal a person has accepted.
4. Prints what it added, what changed and what it could not read.

The repository is the one `gh` resolves for the checkout. `config.json`
is a definition a person trusts, so turning a board on asks every
teammate for `lilcaddie trust` again, and `lilcaddie ci` judges a change
to it only once it is in the base branch. Both are intended.

### Taking a piece, across machines

The local claim is atomic because it is one SQLite transaction. An
issue's assignee is not: two machines can both assign, and an assignment
never runs out. So a claim on a piece that names an issue is three steps:

1. Write a comment on the issue: one line in a fixed form naming the
   claimant, the agent and the minutes asked for.
2. Read the issue's comments back.
3. The claim that holds is the earliest claim comment that has not run
   out and has no release after it. If it is this machine's, claim the
   row here as now and assign the issue to the person; if it is another's,
   record nothing, and say who holds it and until when.

Who wrote a comment is what GitHub says, never what the comment says. A
claim comment counts only where GitHub gives its author as an owner,
member or collaborator of the repository, so that a stranger cannot hold
a piece by typing the fixed form on a public issue.

A claim runs out at the time GitHub gave the comment, plus its minutes.
Order is decided by GitHub's clock alone, so two machines' clocks never
decide who was first. A machine's own clock is used only to ask whether a
claim has run out, with a margin of two minutes. Keeping a claim is
another comment; releasing is another. `work.claimed` and `work.released`
are written here as now.

### Who a person is

- An approver may carry a GitHub login: `github` beside `name` and `key`
  in `.lilcaddie/approvers.json` (`approverSchema`).
- On a repository with a board, a claimant is that login, not the
  machine's user name, which two machines can share.
- An agent's name inside a checkout is unchanged: a phase's `by` and
  `apartFrom`, and a file reservation, match on it, and two teammates'
  agents called `claude` are in two different records. On the board a
  claim is told apart by the pair: the login and the agent's name.

### Closing a piece

A piece that names an issue is done when a pull request that names the
issue has merged and `lilcaddie bundle check` gives its commits
`verified`. Until the record has been pushed to and fetched from a real
remote, and a squash has been seen, a person closes it, as a person does
today for a run in another checkout.

### What lilcaddie writes on an issue

Claim, keep, release and done: each one fixed line, with a link to the
pull request for done. Never a goal's note, a gate's message, a prompt or
anything a session wrote.

## What it does not do

- It does not accept work. An issue with the label is a proposal here.
- It does not carry memory, decisions or the code map between machines.
- It does not let one person approve another's run.
- It does not open a pull request or push a branch. That is a later
  step, and a person's command.
- It does not talk to anything but GitHub. `provider` is there so that a
  second one is a new member of a tuple and not a new design.

## The decisions

The owner decided all four on 2026-12-13, each as recommended.

1. **What makes an issue accepted work.** Either the label is the
   acceptance, where a person who may write to the repository applied it;
   or the label only makes an issue eligible, and each machine's person
   accepts it with `work accept`, which already takes several ids.
   **Recommended: the second.** `gh` uses the person's own login, so an
   agent in that person's shell can apply a label as them, and the label
   then proves nothing about a person. `work accept` refuses inside an
   agent's process, and the person reads the goal as they accept it. The
   cost is one command a machine; a standing rule that lifts it belongs
   with `docs/design/standing-approval.md`, not here.
   **Decided: the second. The label only makes an issue eligible.**
2. **Where a claim is kept.** A comment in a fixed form, as above; or a
   label a person; or an assignee alone. **Recommended: the comment.** It
   is the only one of the three with a time GitHub sets and an order two
   machines agree on.
   **Decided: the comment.**
3. **Who a person is.** A GitHub login on an approver, as above; or
   leave names as they are and accept that two machines can share one.
   **Recommended: the login**,
   set by `lilcaddie key enroll --github <login>`, which is human-only
   already.
   **Decided: the login.**
4. **What may be written on an issue.** Fixed lines only, as above; or
   also the run's report. **Recommended: fixed lines only.** A report
   holds what sessions wrote, and an issue is public where the repository
   is.
   **Decided: fixed lines only.**

Also the owner's, under `AGENTS.md`: the three columns need a migration,
and `lilcaddie work sync` would be the first place lilcaddie itself, and
not a gate a loop names, starts a program that uses the network.
**Decided: yes to both.** The migration is built (step 1) and was approved
as a one-way decision of that step's run; nothing starts `gh` yet.

## What has to be checked first

- What `gh issue list --json` and `gh issue view --json comments` print,
  seen from a real repository and kept as recorded answers for the tests,
  as the `pr-ready` gate's were. Neither has been run for this.
- Whether a comment's time can be relied on as written here: that it is
  set by GitHub, and that an edited comment keeps its first time.
- What `gh` says with no login, with no network and at a rate limit, so
  that each is told apart and none is taken for "no issues".
- A push and a fetch of `refs/lilcaddie/runs/*` on GitHub, and what a
  squash merge leaves of the `LilCaddie-Run` line. Closing on a merged
  pull request waits on these.

## The order to build it in

Each step ends in something a person can try, and is its own pull
request.

1. **The link.** The three columns, the payload of `work.added`,
   `work.synced`, and `source` and `external` in `work list`, its
   `--json`, the MCP tools and the viewer's Work page.
2. **Taking issues in.** `work.board`, `lilcaddie work sync`, a line in
   `doctor` for `gh` and its login, tests with recorded answers.
3. **Identity.** `github` on an approver, and the names above.
4. **Claims.** The three steps above, for claim, keep and release.
5. **Closing.** After the checks on the record above.
6. **Looking again.** `lilcaddie away` and `run --from-queue` sync before
   they take work.

What an agent building a step is told, step by step, is in
[`team-board-plan.md`](team-board-plan.md).

## What was built

### Step 1: the link

Built on 2026-12-13 as one run of the `feature` loop, whose own documents
are in `docs/features/team-board-link/`.

`work_items` has the three columns, from the migration
`packages/core/drizzle/0013_work_source.sql`, which `db:generate` wrote:
`source` is not null and defaults to `local`, so every piece already in a
store reads as local and no row is rewritten. `WORK_SOURCES` in
`packages/core/src/store/schema.ts` is the one tuple. `addWork` in
`packages/core/src/work/work.ts` writes the three in the row and in the
`work.added` payload, in the one transaction it already had; a payload
from before has none and is read as local by `workAddedSchema`, a schema
default and not a cast. `work list`, its `--json`, the agent's
`work_list` and the dashboard's Work page show the issue a linked piece
names. Nothing reads GitHub and nothing starts `gh`.

Where it differs from the design:

- **A unique index on `external`.** The design did not say how one issue
  is held to one piece. `addWork` looks for a piece that already names
  the issue and refuses, naming it; the index `work_items_external` holds
  any writer that does not come through `addWork`. SQLite counts every
  null as different, so local pieces are not affected.
- **An issue's name is kept in lower case.** GitHub reads an owner and a
  name without regard to case, so `Acme/App#12` and `acme/app#12` are one
  issue: the name is turned to lower case as the link is read, and the
  row, the event and the index hold that one form.
- **`seenHash` is the column `seen_hash`.** It is `seenHash` in the code
  and in the event's payload, as the table above has it. It is kept and
  recorded, and shown nowhere.
- **A linked piece is added only through the engine's `addLinkedWork`,**
  which no command and no tool calls: `work add` and `work_propose` parse
  an input that takes no issue name, so an agent cannot plant a link. The
  piece is always `proposed`, whoever adds it, which is decision 1, and
  `addWork` holds that itself for any piece with a link. Until
  step 2 is built, only a test has made a linked piece.
- **`work.synced` is a kind the ledger knows and nothing writes yet.** Its
  payload is `{id, found}`, with `found` one of `changed`, `closed`,
  `reopened`, read by `workSyncedSchema`. Step 2 writes it.
- **The index's own refusal has no error code.** The store begins every
  write transaction `immediate`, so `addWork`'s check and its insert are
  one step and it cannot reach the index's refusal; a refusal for an
  issue already named is `E_INVALID_INPUT`.
- **Conformance gained a tenth check,** that every piece has the source
  its ledger event gave it. The existing check of `work_items` compared
  only which event a row points at; this is the first that compares a
  row's columns with a payload. It also holds the event to be the
  piece's own, counts a piece whose event is missing as differing, and
  compares every piece, 10,000 at a time, so a long queue is neither
  skipped nor failed for its length.
- **The issue name is shown as text, never as a link.** A line of the
  queue ends its standing with `from owner/name#number`, and the Work
  page shows a `from …` badge. Nothing in this step knows an address for
  an issue.
- **The branch is `run/team-board-link`, not `feature/team-board-link`.**
  The step was started in a worktree of its own, beside a checkout that
  held another live run, and lilcaddie's worktree start names the branch.

Not tried: a store written by the released 0.1.5 opened by the new build;
an older build opening a store the new build has migrated. The test of an
existing store builds its database from migrations 0000 to 0012.
