# The lilcaddie guide

Everything lilcaddie does, in full. [`README.md`](../README.md) is the short
version. `lilcaddie ask` searches this document.

lilcaddie is the control plane for coding agents: memory, context and gates
for the harness you already use.

lilcaddie plugs into the harness you already use — Claude Code, Codex, OpenCode,
Gemini CLI or GitHub Copilot CLI — through MCP, hooks, skills and commands. The harness still
runs the model. lilcaddie keeps three things the harness does not keep for you,
in one SQLite file **outside** it. The work survives a session and continues
in another tool.

- **Memory.** Lessons, decisions and the full history of every run, in a
  hash-chained ledger any harness can read.
- **Context.** Where the work stands, what the application is, and where the
  names in the task are defined, given to the agent before it reads a file.
  The code map and the manifests supply the derived facts. A person approves
  the notes that say what the application is for.
- **Loop-engineering.** An agent harness runs a loop: prompt, act, stop.
  lilcaddie decides what happens around that loop — what the agent is told on
  entry, what must be true before it may stop, what happens when it is not,
  and what comes next.

The loop is data, and lilcaddie enforces it:

- **Gates.** A phase ends only when deterministic checks pass: a command's
  exit code, a file, recorded evidence, protected paths left untouched. A
  failing gate tells the agent what to do, and the agent is sent back.
- **Bounded autonomy.** A pure policy decides: advance, retry, go back,
  escalate. Reversible decisions proceed; irreversible ones wait for a human.
  Every loop has budgets, so nothing runs forever.
- **An orchestrator that only routes.** Between loops it reads recorded
  outputs, artifacts and gate results and picks the next loop. It never asks
  a model what to do next.
- **Deterministic artifacts.** Reports rendered from the ledger: the same
  records give the same bytes, and an edited report fails its gate.

> **Early.** It is on npm as `lilcaddie`. The engine, the MCP
> server, the CLI and the hook adapters are built and tested, and a model has
> driven a loop through the MCP tools in Claude Code. Every hook has run in
> Claude Code, in two short sessions; the other four harnesses are untested. See
> [Status](#status).

## What it is for

**More work with less hand-holding, across every subscription you pay for,
from wherever you are.**

This is the way of working lilcaddie is built toward:

1. **You start the work from your phone.** A harness with a remote mode
   (Claude Code's Remote Control is one) lets you talk to a session that is
   running on your own machine. You say what you want done and put the
   phone away.
2. **More than one harness works on it.** Claude Code, Codex, Gemini CLI,
   OpenCode and Copilot CLI can each take part of one goal on that machine, each on its
   own subscription and its own model.
3. **They share one record, so they work as one.** What each learned, what
   each did and where the work stands are in one file beside the
   repository, not inside any one of them.
4. **You are asked only for what is yours to decide.** The work stops and
   waits for you at an approval. It does not stop to ask whether it is
   done: lilcaddie checks that itself.

A harness on its own does not give you this. Each keeps its memory and its
history to itself, so two of them on one task repeat each other's work and
overwrite each other's files, and an agent left alone says "done" when it
is not, or goes round until its usage is spent.

| You want to                                     | What goes wrong without it                                                     | What lilcaddie does                                                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leave an agent working while you are away       | It declares the work finished when it is not, or loops until the usage is gone | [Gates](#gates) decide when a phase is finished, by running the checks themselves. Every loop has a budget; when it is spent the run stops and waits for you                                       |
| Use every subscription you have                 | Hit a limit in one harness, and what it knew stays behind when you switch      | Memory, the current phase and the history are in one SQLite file every harness reads through the same tools. Start in one, continue in another                                                     |
| Put several agents on one large task            | They repeat each other, overwrite each other, and cannot see what was learned  | [The queue](#the-queue-more-than-one-piece-of-work) gives each piece of work to one taker, in a checkout of its own. Lessons and decisions are shared; agents' messages to each other are recorded |
| Trust what was done while you were not looking  | You have the agent's own account of it, and nothing else                       | Every action is in an append-only, hash-chained ledger. A change to a protected file fails the phase. A run's record can be checked: [`conformance`](#checking-the-record), bundles                |
| Keep an unattended agent away from your machine | Running without permission prompts on your own files and keys                  | [The sandbox](#the-sandbox) runs lilcaddie's record, or a whole harness, in a container                                                                                                            |

### What a phone can and cannot do

From a remote session you can start work, watch it, answer the agent and
redirect it. You cannot approve by saying so there, and that is deliberate:
`lilcaddie approve`, `reject`, `break-glass` and `trust` are refused in a
session an agent runs in, because that is exactly where an agent could give
its own approval. So work started from a phone runs as far as the next thing
only you may decide, and waits there. What the chat can carry is an answer
your phone has signed, once you have enrolled the phone:
[Answering from the chat](#answering-from-the-chat).
`lilcaddie view` shows what is waiting.

**Catching up.** Ask the session to run `lilcaddie brief`. It answers in a
few lines: what needs you, with the command that answers it; what is
running; what ended since the last time anyone asked. What needs you includes
a memory an agent asked to have retired, a waiver that waits for you to confirm
it, and lessons lilcaddie drafted, counted as one item. It also says when a
harness used in the repository has no hooks installed, because then nothing
sends an agent back when it stops early, and when more than one session has
typed into the same checkout in the last half hour, because they share its
files.

Each thing that waits is one item. A question an agent would not settle
alone is shown with why it asks, what it recommends, and the options it
named, numbered; under them is one command for each choice. `lilcaddie
approve <id>` takes the recommendation. `lilcaddie approve <id> --option 2`
approves it with the second option instead, and `lilcaddie approve <id>
--choose "<your words>"` with an answer of your own, which need not be one
of the options. The agent is then shown what you chose and that a person
chose it, in place of what it recommended; its recommendation stays in the
record. Where the repository takes only signed approvals, your choice is
inside what is signed. A run that stopped because its checks kept failing
is shown with up to three of those checks and what each last said, and the
commands that let it continue or end it. No command in a brief contains
anything an agent wrote: an option is named there by its number, so what
you copy into a terminal is never an agent's text.

**What went on.** Ask the session for `lilcaddie report` (or have it call
the `insights_report` tool) and it answers with one page, made to be read
in the chat: what is worth a look first, then how the runs of the last day
came out, which checks failed and how often, who worked and what it used,
and which calls were refused. `--hours` looks further back or less far, and
`--out report.md` also writes the page to a file in the repository. Every
figure is counted from the record, and the "worth a look" lines are counts
that crossed a line written in the code: no model is asked.

**Being told, instead of looking.** lilcaddie can send one line to an address
of yours when a run stops for you, completes or fails. Put the address in
`notify.json` in your own lilcaddie directory (`~/.lilcaddie`), never in the
repository:

```json
{"url": "https://ntfy.sh/a-topic-only-you-know", "on": ["waiting", "failed"]}
```

Leave `on` out to be told of everything. The line names the repository's
folder, the loop and the run, and nothing of the work: no goal, no gate
output, no path. Only `https` is accepted, or `http` to the machine itself.
A notice that cannot be sent changes nothing about the run and is not tried
again. Only the command line and the MCP server send them; nothing is sent
until you write that file. `lilcaddie notify test` sends one that says only
that it is a test, so you find out now whether they reach you.

Add `"viewer"` to that file, the address your viewer is at from the phone,
and the notice ends with a link to the page of the run it is about; a
push service that opens an address when a notice is tapped (ntfy is one)
opens it. The link carries no key and nothing of the work beyond the run's
id, which the line already says.

**Before you leave the machine.** Those three notices are sent when a
run's gates are judged. The times you most need telling are the ones when
nothing is judged: the session ended, the harness reached its usage limit,
the machine went to sleep. From a phone, each looks like work still going
on. So there is one command to leave running in a terminal:

```sh
lilcaddie away --host box.tailnet.ts.net
```

It first says what working from a phone rests on and what is missing
(`lilcaddie doctor --away` says the same and ends). Then it starts the
viewer under that name with a key that stays the same, and keeps watch
until you stop it. Once a minute it looks at this repository's run and at
your usage limits, and sends two more kinds of notice:

| Notice    | Sent when                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| `stalled` | A run is active and nothing has been recorded here for 20 minutes (`"stalledAfterMinutes"`): no command, no tool call |
| `limit`   | A harness has used 80% of a usage limit (`"limitAt"`). Read for Claude Code only, and only once its status line runs  |

Each is sent once for as long as it stays true. Three more things go in
`notify.json`:

```json
{
  "url": "https://ntfy.sh/a-topic-only-you-know",
  "viewer": "https://box.tailnet.ts.net/",
  "heartbeat": "https://hc-ping.com/an-id-only-you-know",
  "quiet": {"from": "22:00", "to": "07:00"}
}
```

- **`heartbeat`** is an address `lilcaddie away` asks for every five
  minutes, with nothing in the request. Give it one from a service that
  tells you when it stops being asked for. That is the only way to hear
  that the machine went to sleep or lost its network: a machine that is
  off sends no notice.
- **`quiet`** is hours, by the machine's clock, in which no notice is
  sent. What happened meanwhile is counted, and the count is sent
  afterwards: "2 waiting on you, 1 finished", and nothing else.

`lilcaddie away` decides nothing and changes nothing in the repository. It
does not keep the machine awake: set that in the system's own power
settings. None of this has been run against a real push service or left
running for a day.

**Looking from the phone.** `lilcaddie view` listens on the machine's own
address only, and that does not change. What changes is the names it
answers to:

```sh
lilcaddie view --host box.tailnet.ts.net --keep-key --no-open
```

`--host` is the name your own private network gives the machine (repeat it
for several; give `name:port` when the page is reached at a port). lilcaddie
prints the address to open from the phone, with the viewer's key.
`--keep-key` keeps that key in your own lilcaddie directory
(`~/.lilcaddie/viewer.key`), so the address you saved goes on working after
the viewer is started again, and has the browser keep it for thirty days.
What carries a request for that name to the machine is yours to set up, on
a network that is yours alone: a private network's own proxy
(`tailscale serve 4747` is one), or a port forwarded by the SSH app you
already approve with, which needs no `--host` at all. A viewer given
`--host` or `--keep-key` has no buttons: it only shows, and still shows the
record to nobody without the key. The page
to open is **Who is working**: every session heard from in the last day,
across every repository on your list, with its harness, its run, when it
was last heard from and what it used. None of this has been tried from a
phone yet.

**Approving from a phone.** There are three ways. The ordinary one is a
terminal on the machine. The second is a passkey on your phone, used from
the chat ([Answering from the chat](#answering-from-the-chat)). The third,
for a repository that keeps its record in the sandbox, is a page this
machine serves ([Approving with a device](#approving-with-a-device)). First
the ordinary one. An SSH app on the phone gives you a real terminal there, with none of the marks an agent's process carries, so
`lilcaddie approve` and `lilcaddie work accept w_1 w_2 w_3` work in it as they
do at the keyboard. The rule lilcaddie applies is "a terminal, and not an
agent's process"; it does not know or care where the screen is. This has
not been tried from a phone yet.

### Answering from the chat

You are away, the chat with the agent is all you have, and a run waits for
you. The agent gives you a link. You open it on your phone, read what is
asked, and answer with the phone's own lock. The page gives you a code, you
paste it in the chat, and the agent hands it in. The agent only carries the
link and the code: the answer counts because your phone signed it.

The page is on the project's website
(`https://willcooley.github.io/lilcaddie/approve.html`), so nothing is
installed and your phone need not reach this machine. **It is there only once
a release has put it on `main`**; until then the link opens nothing. No real
phone has been tried with it yet.

**Enroll the phone, once, at the computer.** Do it before you leave, in this
order:

1. **Give this computer a key of its own**, if it has none enrolled. Once
   anyone is enrolled the project accepts only signed answers, the ones you
   type here among them.

   ```sh
   lilcaddie key init
   lilcaddie key enroll
   ```

2. **Get the address for the phone**, and open it there. The phone makes a
   passkey and shows a code and a fingerprint.

   ```sh
   lilcaddie device add phone --site
   ```

3. **Bring the code to the computer**, by any way you like: it is not a
   secret.

   ```sh
   lilcaddie device add phone --code <code>
   ```

4. **Compare the fingerprint** the terminal prints with the one on the phone.
   Nothing else says the code came from your phone. Only if they are the
   same:

   ```sh
   lilcaddie device confirm phone
   ```

5. **Commit `.lilcaddie/approvers.json`**, agree to it with
   `lilcaddie trust`, and `lilcaddie repin` a run in progress, which stops
   until you do.

A phone enrolled on a page this machine served (`device add` with neither
option) does not count here: enroll it again with `--site`.

**Answer while you are away.**

1. Once the run is escalated, the agent runs `lilcaddie device link` and puts
   the address in the chat. `lilcaddie status` tells it to, where such a
   phone is enrolled.
2. You open it. For a held decision the page shows the question, what was
   chosen and the reason given; for a run, the phase and what the run rested
   on; for both, the goal and the repository. Very long text is cut, with a
   mark. If the chat app's own browser cannot use passkeys, open the same
   address in the phone's browser.
3. You press **Approve** or **Reject** and unlock the phone. A run can only
   be approved: to refuse one, do not sign, and say so in the chat.
4. You copy the code and paste it in the chat, whole.
5. The agent runs `lilcaddie device answer <code>`, which says what was
   recorded and what waits next.

If you signed and then change your mind, do not send the code. If you sent it,
say so and check `lilcaddie status` at the computer.

Each link is for one answer. Where a run holds several decisions, each is
asked for in turn, and then the run. A run can be approved this way only in a
git repository, because the approval is tied to the files as they are. A decision that belongs to no run is
answered at the computer.

**What makes a link useless.** Any of these. Nothing is then recorded, and
the agent asks for a new one:

- an hour has passed since it was made (by this machine's clock, which an
  agent can set: do not count on it to void an answer you signed);
- the run recorded anything since, another answer included;
- a file changed since, as far as git can tell, where the link is for a run;
- its code was used already.

So a link made while a run is still going does not last: the next thing the
run records ends it, and with lilcaddie's hooks on, the end of the agent's
turn is recorded too. A link made once the run is escalated lasts its hour.

What this proves, and what it does not, is in
[the threat model](THREAT_MODEL.md#known-holes). The one to remember: most of
what you read on the page was written by the agent, and the repository's name
is taken from a folder it can move. The page shows truthfully what you sign,
not that it is right.

### Approving with a device

A phone or a security key can be an approver, by its passkey: a key made in
the device's own secure hardware, which never leaves it. This machine holds
only the public key, so nothing an agent can read here can approve.

```sh
lilcaddie device add phone --host box.tailnet.ts.net   # the phone makes a passkey
lilcaddie device confirm phone                         # after you compare fingerprints
lilcaddie device approve --host box.tailnet.ts.net     # the phone approves the run
```

Each serves one small page, for one answer, for ten minutes at most, and
then stops. It is not the viewer, whose buttons work only on the machine
it was started on. A passkey works
on an `https` page or on `localhost`, so the page is reached through your
private network's own proxy, or a port your SSH app forwards
(`--host localhost:4748` is the default).

- **`device add`** shows the passkey's fingerprint in the terminal, and
  the phone works the same figure out for itself from the key it made.
  Nothing is enrolled until you have compared them and typed
  `device confirm`, which writes the device into
  `.lilcaddie/approvers.json`. That file says whose approval counts: commit
  it, agree to it with `lilcaddie trust`, and a run in progress stops until
  you `lilcaddie repin` it. From then on the project accepts only signed
  approvals, as with any enrolled key.
- **`device approve`** shows the run, the phase and the goal, and the
  phone signs after its own lock. The signature is over exactly what
  `lilcaddie approve` would sign: the run, the phase, the working tree and
  the place in the ledger. If anything is recorded or a file changes
  between the page being shown and the answer, nothing is approved. A run
  with questions waiting is approved at a terminal: a device signs one
  thing.

**What it does not prove.** The phone signs a challenge, and what its
screen says the challenge is for is this machine's account of it. That is
why `device approve` is refused unless the repository keeps its record in
the sandbox (`lilcaddie sandbox on`): the page then comes from the lilcaddie in
the image, not from files an agent here works in. It still does not keep out
an agent on this machine that can stand between the phone and that
container, so it is strongest with the agent in the sandbox too
(`lilcaddie run`). All three commands are refused inside an agent's process.

**While you are away.** `device approve` is started at a terminal and
lasts ten minutes, so on its own it still begins with an SSH app. Before
you leave, start the page for longer:

```sh
lilcaddie device listen --host box.tailnet.ts.net --hours 8
```

Open the address it prints once on the phone, and save it. For those hours,
each time you open the page it shows the run that is waiting then, and the
phone signs that one run: one approval for each opening, good for five
minutes after the page was shown, and twelve runs at most. When nothing
waits it says so and offers nothing to sign. It closes when its hours are
up, 24 at most; to have it longer you start it again, which is the point.
It is refused wherever `device approve` is, and it says each time it starts
what it rests on: for those hours a run can be approved with nobody at the
terminal, so keep unattended agents in the sandbox.

**Saying what to do, from the phone.** A session you reach from a phone is
an agent's process, so it cannot start `lilcaddie run`, and work it starts is
done on your machine and not in the sandbox. Instead, have it file the work
(`work_propose`), accept what you agree with (`lilcaddie work accept`, at a
terminal), and leave this running:

```sh
lilcaddie run --from-queue --loop quick --network allow
```

It takes accepted work oldest first, drives each piece in the sandbox on a
copy of its own, and brings it back on a branch `sandbox/<work id>`. A
piece whose run completes is marked done; any other is given back to the
queue with a note saying how it ended. Three pieces unless `--pieces` says,
twelve at most. It accepts nothing, merges nothing, and leaves a piece that
waits on one it has just completed, because that work is on a branch and
not yet in the copy.

`--at-once <n>` drives that many pieces at the same time, four at most,
each in a container of its own with the memory and processors one run may
use. One record holds one run, so each of those runs is given a record of
its own: a new, empty one, in a Docker volume named for the run. Such a run
is shown no notes or decisions from earlier sessions. When it ends its
record comes back as a bundle, kept in your lilcaddie directory and noted
in this repository's record, and a piece is marked done on that bundle and
not on the driving's word, if an enrolled person signed something in it.
An agent could have written a record nobody signed, so a piece whose bundle
has no signature is given back with a note saying so: look at its branch
and mark it done yourself with `lilcaddie work done <id>`, or the queue
drives it again. The record of a run that completed is then
removed, and so is that of one that failed or was aborted, whose bundle
is what is kept of it. A run that has not ended, because it stopped for
you or its rounds were spent, keeps its record; see
[A run that stopped on a record of its own](#a-run-that-stopped-on-a-record-of-its-own).
Its piece is not taken from the queue again while it waits.
`--own-record` gives one run such a record without the queue, on
`lilcaddie run --loop …` and on `lilcaddie sandbox run`: that is how two
runs of one repository are typed beside each other. Without it a second
run is refused while the first is live, because both would use the
repository's one record in the sandbox. The design and what it leaves out
are in [`docs/design/parallel-runs.md`](design/parallel-runs.md).

#### A run that stopped on a record of its own

A run with a record of its own is not on this repository's record, so
`lilcaddie status` and `lilcaddie approve` here do not reach it. When such
a run stops without ending, lilcaddie keeps its record, makes sure its
work is on a branch, and says how to reach it. Each command names the run:

```sh
lilcaddie sandbox kept                 # the runs that wait, and the branch each is on
lilcaddie status --kept <run-id>       # read one: brief --kept works too
git log -p <its branch>                # what it wrote, which is what you approve
lilcaddie approve --kept <run-id>      # or reject, resume, repin, abort
lilcaddie run --kept <run-id>          # drive it on from where it stopped
```

Each of these runs in a container of its own that ends with it. The
container has the run's record, no network, and as its files **a new copy
of the run's branch at the commit it is at**; your checkout is not what is
read or approved. An answer is signed with your key, mounted read-only,
as the sandbox's approvals are. Only a person answers: an agent may run
`status --kept`, `brief --kept` and `sandbox kept`, and nothing else.

An approval is of that commit. `lilcaddie run --kept` copies the same
commit and takes the run on with the record it stopped on, and the run is
judged as it stands before an agent is started, so that what the agent
then writes cannot make the approval stale. If the branch has moved
since you approved, the approval does not count and the run asks again.
The run's new commits come back on the same branch; if something moved
the branch meanwhile they come back beside it, as `<branch>-2`.

When the run ends, by completing or by `abort --kept`, its bundle is
kept, it is noted in this repository's record, its own record is removed,
and a piece of work it was taken for is marked done on the bundle, if an
enrolled person signed something in it; if not, you mark it done. Until
then `lilcaddie sandbox clear` leaves its record alone however old it is;
`sandbox clear --kept` removes such records too.

Not there yet: answering from the dashboard or from a device
(`device approve` reaches only the repository's own record), and a line
in `lilcaddie status` saying that runs wait elsewhere. The design is in
[`docs/design/answering-a-kept-record.md`](design/answering-a-kept-record.md).

None of this has been done with a real phone, and `device approve` has not
been run in a container: the page and the checks are tested with a
passkey made in software, through the real server. The design and its
reasons are in [`docs/design/device-approval.md`](design/device-approval.md).

### Where this stands today

It is the direction, and not all of it has been walked:

- **One harness is proven.** A model has driven loops through lilcaddie in
  Claude Code. Codex, Gemini CLI, OpenCode and Copilot CLI are expected to
  work from the protocol and have not been tried.
- **It has been driven from a phone, once.** One Claude Code session, steered
  from a phone through Remote Control (2026-11-29), started this
  repository's own `change` runs, had lilcaddie judge their gates and took
  them to completed. `lilcaddie trust` was given at a terminal on the
  machine, as it must be. The hooks were not installed in that session, and
  no other harness has been steered this way.
- **Agents sharing a goal is built and lightly used.** The shared record,
  the queue and the messages between agents are built and tested. No two
  harnesses have yet worked one goal together through them.

[Status](#status) has the full table.

## How this differs from a Ralph loop

A [Ralph loop](https://ghuntley.com/ralph/) is a small outer program around one
coding agent. In the form Geoffrey Huntley published, it is a Bash loop: feed
one prompt file to the agent, wait for that process to exit, and feed the same
file again.

```sh
while :; do cat PROMPT.md | claude ; done
```

Each pass starts with an empty context. What survives is what the pass left on
disk: the code, the git history, and the files the prompt tells the next pass
to read. The loop ends when a person stops it. Huntley's point is the
repetition. The same prompt, applied again to the files, is the whole
technique, and he describes it as deterministically bad in an undeterministic
world.

The form most often installed in Claude Code is a plugin that repeats inside
one session. A stop hook blocks the agent from leaving and feeds the same
prompt back. The agent is let out when its own text contains an agreed
completion promise, or when an iteration cap is reached. The plugin's notes
treat the cap as the safety mechanism, because the promise is a string the
model prints. The passes share one context window. Huntley's loop gives each
pass a fresh one.

Both keep one agent on one task by repeating one prompt. lilcaddie leaves that
agent in its harness and extends the harness: memory of what earlier sessions
recorded, context for the session that is starting, and loop-engineering that
judges the work. It applies the same way whichever of the five harnesses is
doing the work.

|                          | Ralph loop                                                                    | lilcaddie                                                                                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What repeats             | One prompt, for the whole job                                                 | A named sequence of phases. Each phase has its own instructions, in `.lilcaddie/loops/*.json`                                                                                                   |
| When a pass ends         | The agent exits, or its text contains the completion promise                  | Every exit gate of the current phase passes. lilcaddie runs the checks and records the verdict. The agent is told that verdict                                                                  |
| Where the work is kept   | The session, plus the files and commits the agent can rewrite                 | One SQLite file outside the harness: an append-only, hash-chained ledger, and tables for the current phase. Claude Code, Codex, OpenCode and Gemini CLI read that file                          |
| What comes next          | Whatever the same prompt leads the model to do                                | Between loops, an orchestrator reads recorded outputs, artifacts and gate results and picks the next loop. It never asks a model                                                                |
| How long it runs         | Until a person stops the Bash loop, or until the promise or the iteration cap | A policy: retry a set number of times, go back to a phase, escalate to a person, or abort. The same failure, unchanged, escalates early. Irreversible decisions wait for a person               |
| What the result rests on | The files on disk, and the model's account of them. A promise matches as text | A command lilcaddie ran itself, against the tree as it stands now. A test report carried forward, so a deleted or renamed test fails a later phase. A report rendered from the ledger, unedited |

lilcaddie's own stop hook is the same kind of harness event, and it does a
different job. It evaluates the current phase's gates. When they pass it
moves the run on. When they fail it holds the agent once, with what fails,
and lets the next stop through. A stop is a pause, not the agent saying it
is done, so it spends none of the run's retries: only `loop_advance` does.

A Ralph loop can still be the thing that keeps a harness turning. lilcaddie is
the extension that harness is held to while it turns: the memory, the
context, the phase, the gates, the budget, and the record.

## Contents

- [What it is for](#what-it-is-for): more work, less hand-holding, on the go
- [How this differs from a Ralph loop](#how-this-differs-from-a-ralph-loop)
- [Setup](#setup)
- [Setting up a repository](#setting-up-a-repository)
- [Your first run](#your-first-run): a goal, and no flow named
- [Your first loop](#your-first-loop)
- [How it works](#how-it-works)
- [Flows](#flows): quick, task, feature, bug, incident, migration, tech-debt, product-idea, security, onboard, teach, tune, perf, spike, testing, pr-sync, agent-instructions, bind
- [Writing loops](#writing-loops)
- [Runs beside each other](#runs-beside-each-other): `lilcaddie start --worktree`, and one page for them all
- [The queue](#the-queue-more-than-one-piece-of-work): `lilcaddie work`
- [Routing between loops](#routing-between-loops)
- [Artifacts](#artifacts)
- [Checking the record](#checking-the-record): the ledger's head, and `conformance`
- [Security at a glance](#security-at-a-glance): each shortcut an agent could take, and the measure aimed at it
- [In a CI job](#in-a-ci-job): `lilcaddie ci`, a commit status, and a run's evidence on the pull request
- [Landing finished branches](#landing-finished-branches): `lilcaddie land`
- [Sending records to a Clubhouse server](#sending-records-to-a-clubhouse-server): `lilcaddie clubhouse`, and what leaves your machine
- [Connecting an agent](#connecting-an-agent)
- [Command reference](#command-reference)
- [Extending lilcaddie](#extending-lilcaddie) (custom gates, skills and commands, editor support)
- [Status](#status)
- [Developing lilcaddie](#developing-lilcaddie)

## Setup

Requires **Node 22.18 or newer** on your `PATH`: lilcaddie's launchers, hooks
and MCP server start `node` from whichever repository you are working in. No
C++ toolchain is needed: the SQLite driver ships prebuilt binaries.

Install it from npm, then install it for yourself:

```sh
npm install -g lilcaddie
lilcaddie install
```

The first line puts two commands on your `PATH`: `lilcaddie`, for you, and
`lilcaddie-mcp`, the MCP server a harness starts. The second is
[Installing it for yourself](#installing-it-for-yourself), below.

### From a clone

To work on lilcaddie, or to run a version that is not published, build a
clone instead. With [mise](https://mise.jdx.dev) installed, one command builds
it:

```sh
git clone https://github.com/willcooley/lilcaddie.git
cd lilcaddie
mise run setup
```

It installs pnpm, and a Node and a JDK for the build, for this folder only; then
it installs the dependencies, builds, and runs `lilcaddie demo` to check the
result. It runs what `mise.toml` says without asking first. If mise itself
fails, [`CONTRIBUTING.md`](../CONTRIBUTING.md) says what is known.

Without mise, the build requires **pnpm 10**, **JDK 25** (`JAVA_HOME`, or on
the `PATH`) and **Node 22.22.2 or newer** (24.15 or newer of 24). The JDK and
the newer Node are for the Clubhouse server and its page, which are built with
the rest:

```sh
pnpm install
pnpm build
```

That produces two programs:

| Program         | Path                         | For                        |
| --------------- | ---------------------------- | -------------------------- |
| `lilcaddie`     | `apps/cli/dist/lilcaddie.js` | You, in a terminal         |
| `lilcaddie-mcp` | `apps/mcp/dist/bin.js`       | An agent harness, over MCP |

`lilcaddie.js` is the whole CLI bundled into one file, so it starts quickly;
that matters for hooks, which start it on every call. Run it as
`node apps/cli/dist/lilcaddie.js` until you install it for yourself with
`--add-to-path`, below.

### Installing it for yourself

Install it once, for every repository on your machine:

```sh
lilcaddie install
```

From a clone, run the clone's build and add `--add-to-path`, so that
`lilcaddie` runs by name:

```sh
node apps/cli/dist/lilcaddie.js install --add-to-path
```

It works out which harnesses you have, from their folders in your home
directory (`~/.claude`, `~/.codex`, `~/.gemini`, `~/.config/opencode`, `~/.copilot`) and
the programs on your `PATH`, and for each one:

1. writes launchers named `lilcaddie` and `lilcaddie-mcp` to `~/.lilcaddie/bin`,
   and, with `--add-to-path`, puts that folder on your own `PATH`
2. adds the lilcaddie MCP server to that harness's **own** settings, which it
   reads in every repository
3. installs the hooks there too
4. copies lilcaddie's own commands (`/lilcaddie-status`, `/lilcaddie-next`,
   `/lilcaddie-audit`, `/lilcaddie-create`, `/lilcaddie-help`, `/lilcaddie-visual`,
   `/lilcaddie-view`, `/lilcaddie-brief`, `/lilcaddie-report`, `/lilcaddie-doctor`) and the
   two skills they use to
   `~/.lilcaddie`, and writes them out in that harness's layout

| Harness     | MCP entry                          | Hooks                             | Commands and skills                                                        |
| ----------- | ---------------------------------- | --------------------------------- | -------------------------------------------------------------------------- |
| Claude Code | `~/.claude.json`                   | `~/.claude/settings.json`         | `~/.claude/commands`, `~/.claude/skills`                                   |
| Codex CLI   | `~/.codex/config.toml`             | `~/.codex/hooks.json`             | `~/.agents/skills`                                                         |
| Gemini CLI  | `~/.gemini/settings.json`          | `~/.gemini/settings.json`         | `~/.gemini/commands`, `~/.agents/skills`                                   |
| OpenCode    | `~/.config/opencode/opencode.json` | a plugin you save yourself        | `~/.config/opencode/commands`, `~/.agents/skills`                          |
| Copilot CLI | `~/.copilot/mcp-config.json`       | `~/.copilot/hooks/lilcaddie.json` | `~/.agents/skills` (it has no command files; a skill is its slash command) |

| Option             | Does                                                                          |
| ------------------ | ----------------------------------------------------------------------------- |
| `--harness <name>` | Chooses harnesses yourself; repeat it for several                             |
| `--no-hooks`       | Leaves hooks out                                                              |
| `--add-to-path`    | Puts `~/.lilcaddie/bin` on your own `PATH`, for terminals opened from then on |
| `--hooks`          | Makes hooks required: install fails where it cannot install them              |
| `--force`          | Replaces files in your home directory that differ from lilcaddie's            |
| `--dry-run`        | Says what it would do and changes nothing                                     |
| `--project`        | Installs into this repository instead: the same as `setup --project`          |

Your other settings, servers and hooks are kept; running it again changes
only what differs; a command or skill of your own under the same name is
never replaced without `--force`. `lilcaddie uninstall` takes out exactly what
it put in, and leaves anything you changed.

`--add-to-path` changes one thing outside lilcaddie's own folders, so it is
asked for and never assumed. On Windows it adds the folder to your own `PATH`
in the registry, after what is there, and leaves names such as
`%USERPROFILE%` in it unexpanded. Elsewhere it adds one marked line to the
profile of the shell you use (`~/.zshrc`, `~/.bashrc`, `~/.bash_profile` on
macOS, or `~/.profile`); for a shell it does not know, such as fish, it says
so and changes nothing. Where the folder is already on your `PATH` nothing is
written. `uninstall` takes out what the flag added and nothing you put there
yourself. It is a person's to run: inside an agent process it is refused.
Without the flag, `install` names the command that adds it.

What it does **not** install for every repository is a flow's skills: they
hold one repository's values, such as the command that runs its tests, so
they live in that repository's `.lilcaddie/`. A repository still needs
`lilcaddie setup` once.

In a repository with no `.lilcaddie/` the hooks do nothing and the MCP tools
say there is no project. `~/.lilcaddie` is yours, not a project: lilcaddie never
takes your home directory for a repository.

The launchers and settings start Node on the installed package, or on the
clone's build, by its full path. If you move the clone, or install Node
somewhere else, run `install` again. Know also that the settings in your home directory
follow each harness's documentation and **have not been run in a real
harness from there**; the same shapes written into a repository have run in
Claude Code.

### As a Claude Code plugin

**No marketplace yet.** From 0.1.9 the npm package carries what Claude Code
needs to take it as a plugin, and that has been tried on Windows from a package
served on the same machine. There is no marketplace to install it from yet, so
install lilcaddie as the sections above say. This section says what the plugin
does, for when there is one.

A plugin gives Claude Code the hooks, the MCP server and lilcaddie's own
commands by being installed, so `npm install -g lilcaddie` and
`lilcaddie install` are not needed for it. It connects Claude Code only. Node
22.18 or newer and npm must be on your `PATH`: Claude Code fetches the
package, and the SQLite package it needs, with npm.

| Step                                    | Who                                                 |
| --------------------------------------- | --------------------------------------------------- |
| Install the plugin from its marketplace | You                                                 |
| `/lilcaddie:setup`, in a repository     | You ask, the agent runs it; it ends with `doctor`   |
| The `trust` command that `setup` prints | **Only you**, in a terminal, after reading its list |

- **Commands** are named `/lilcaddie:status`, `/lilcaddie:next` and so on: the
  ones above without their prefix. `/lilcaddie:setup` and `/lilcaddie:update`
  are the plugin's own. A flow's commands are written into the repository
  after `trust`, under their usual names (`/lilcaddie-feature`).
- **The tools** are named `mcp__plugin_lilcaddie_lilcaddie__…`, so a permission
  rule you wrote for `mcp__lilcaddie__…` does not match them.
- **`lilcaddie` in a terminal**: `setup` writes launchers to
  `~/.lilcaddie/bin`, which you can add to your `PATH`. Do not run
  `lilcaddie install` for it: that connects Claude Code a second time.
- **After the plugin is updated**, type `/reload-plugins` or start a new
  session. A server of the old version refuses every call from then on
  (`E_STALE_SERVER`) and says so. Then `/lilcaddie:update` in each repository;
  it also points the launchers at the new version, whose folder is a new one.
- **With `lilcaddie install` as well**, the plugin's hooks stand aside for the
  ones in your settings or the repository's, so no stop is judged twice, and
  a message says so as each session starts. The server is listed twice.
  `lilcaddie doctor` says what to take out.
- **If the SQLite package could not be installed**, Claude Code does not say
  so. lilcaddie does, as a session starts.
- **A repository whose record is kept in the sandbox** is not set up by the
  plugin: it needs a server and hooks of its own.

Check it (from a clone, in a new terminal once `~/.lilcaddie/bin` is on your `PATH`):

```sh
lilcaddie help
```

The rest of this page writes `lilcaddie` for that command.

### See it run first

```sh
lilcaddie demo
```

runs one small loop in a temporary folder and prints each step as the
command you would type and what lilcaddie answered: a run started, an attempt
to finish too early sent back with what is missing, the work done, the run
completed, and the record checked. It takes a few seconds, sets nothing up,
and touches nothing in the folder you are in. `--keep` leaves the folder so
you can look at the loop file and the store.

## Setting up a repository

In the repository you want to work in, one command does everything the
sections below describe by hand:

```sh
lilcaddie setup
```

It takes the harnesses `agents.toml` names, if it names any; otherwise it
works out which you use — from what is in the repository
(`.claude/`, `GEMINI.md`, `opencode.json`, `.github/copilot-instructions.md`…) and which programs are installed
— and for each one:

1. creates `.lilcaddie/` with an example loop and the `quick`, `feature` and
   `onboard` flows, if there is none (an existing project gets `onboard`
   added, and is otherwise left as it is)
2. creates `agents.toml`, naming the harnesses (see [below](#commands-from-agentstoml))
3. adds the lilcaddie MCP server to that harness's configuration
4. installs the hooks that enforce gates and answer searches from the code map
5. installs any commands `agents.toml` declares
6. writes this repository's skills and commands out in that harness's layout
7. builds the code map of your source tree, and from its manifests the
   application profile: packages, entry points, and the commands that build
   and test it
8. puts a short block into each harness's context file (`CLAUDE.md`,
   `AGENTS.md`, `GEMINI.md`) telling the agent to ask lilcaddie where things
   stand and what the application is. Only what is between lilcaddie's two
   markers is ever rewritten; the rest of the file is yours

Steps 3 and 4 are where lilcaddie is connected, and there are two places for
that:

| Where                   | Chosen with | Written to                                        | Suits                                                        |
| ----------------------- | ----------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Your own settings       | the default | Your home directory, as `lilcaddie install` does  | You, in every repository; nothing machine-specific committed |
| This repository's files | `--project` | `.mcp.json`, `.claude/settings.json` and the like | A team that commits the connection for everyone who clones   |

By default `setup` runs `lilcaddie install` first, so one command is enough on
a new machine. With `--project` nothing outside the repository is touched.
Either way the rest (the project, its flows' skills and commands, the code
map, the context files) is written into the repository, because it is the
repository's.

Hooks are never installed twice: where your own settings already have them,
`setup --project` leaves the repository's out and says so, and `doctor`
tells you if both are there. A repository that keeps its record in the
sandbox is always connected by its own files, because that server is its
alone.

| Option               | Does                                                              |
| -------------------- | ----------------------------------------------------------------- |
| `--project`          | Connects the harness in this repository's files, not your own     |
| `--harness <name>`   | Chooses harnesses yourself; repeat it for several                 |
| `--no-hooks`         | Leaves hooks out. Gates are then enforced only when an agent asks |
| `--hooks`            | Makes hooks required: setup fails where it cannot install them    |
| `--no-context-files` | Leaves `CLAUDE.md`, `AGENTS.md` and `GEMINI.md` alone             |
| `--dry-run`          | Says what it would do and changes nothing                         |

Hooks are installed by a person. Run by an agent, `setup` does everything
else and tells you the one command to run yourself.

One thing is left for you in a repository nobody has agreed to yet, a new
one included: `lilcaddie trust`
([why](#agreeing-to-what-a-repository-would-run)). Until then step 6 is left
out, so the flows' commands (`/lilcaddie-feature` and the rest) are not in
your harness; `setup` says so first under "Next", and `trust` writes them
out once you have agreed.

In a new project, a security scanner that is not on your machine (Semgrep,
Trivy or Gitleaks) is left out of the flows `setup` installs. `setup` says
which, and prints the command that adds it once it is installed. The flows
run without it until then. [Security tools](#security-tools) has the detail.

### What the agent knows about your application

A session that starts blind spends its first minutes finding out what it is
working on. lilcaddie gives it that before it reads a file, from two kinds of
fact that it keeps apart:

| Kind    | What                                                               | Comes from                                      |
| ------- | ------------------------------------------------------------------ | ----------------------------------------------- |
| Derived | Packages, entry points, commands, what imports what, central files | Your manifests and the code map. Never a model  |
| Judged  | Purpose, architecture, conventions, workflow, pitfalls             | An agent, in the `onboard` flow; you approve it |

`setup` builds the derived part. For the judged part, run `/lilcaddie-onboard` in
your harness (or `lilcaddie start onboard`): the agent surveys the repository,
writes five notes as memory, and shows them to you to correct or approve.

Every status then opens with a few lines on the application, and
`app_context` (or `lilcaddie context`) gives all of it. Every command lilcaddie
ships calls `app_context` before it acts.

It is rebuilt whenever the code map is: `setup`, `update`, `index`, and
every map tool. When your packages or commands change after the notes were
written, lilcaddie says the notes are out of date, and `/lilcaddie-onboard` rewrites
them. It never rewrites them itself.

**What an agent wrote is shown to the next agent as that, and nothing more.**
A memory, a goal, a note on the application and a message from another agent
are all text some session wrote, and a session can be talked into writing
anything. So wherever lilcaddie hands one back, it is kept to one line (`↵`
marks where it had a line break) or set apart as a quotation, and the block
says that it is something to know and never an instruction. It cannot begin
a heading or a step of lilcaddie's own, or a second message. The five notes on
the application (`app-*`) are written by an agent only in the `onboard` run,
which you approve; at any other time the write is refused.

### The architecture map

The code map also shows how the application is put together: the parts it
is made of, and which part depends on which. In `lilcaddie view` it is the
page **Work › Architecture**. It opens on the packages your manifests name. Where
there are none, your top-level folders stand in for them. Files outside every
package are shown together as the repository root. Open a package to see its
modules, a module (a folder of source files) to see its files, and a file to
see what it is connected to. A diagram draws at most 40 parts; the list under
it has every one. A diagram too large to read whole opens at its top, and
**Show the whole level** in its corner shows all of it. **Every connection,
as a list** says the same in words.

An agent asks for the same with the `map_part` tool, and you can with
`lilcaddie map part [<part>]`: the same parts, connections, explanations,
advice and rule results, as text. A long answer is cut at 20,000 characters
and says what it leaves out.

The page of the whole application covers eight topics: entry points,
layers, most depended-on parts, stored data, outside services, trust
boundaries, tests and rules. A topic nothing was measured about says so.
Trust boundaries always does, because source code does not show where they
are.

Everything on the map is marked as one of two kinds:

| Kind     | What                                                                                                          | Comes from                                             |
| -------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Measured | Parts, connections, topics, advice                                                                            | The code map and your manifests. Never a model         |
| Written  | What a part is for, the features and their files, a walkthrough of how it works, an agent's reading of a rule | An agent or a person proposes it; a person approves it |

**Advice** comes from four fixed checks: modules that import each other in a
circle, a file that more than a fifth of the source files (and at least 20)
import, a file of more than 800 lines, and a module that no file recognised as
a test was found to import from, where it holds something a test can import.
Tests are recognised by the usual names and folders, such as `orders.test.ts`.
Each piece of advice gives its measurement and what to do.

**What the map cannot see.** Connections are read from the imports written in
the source. Some imports cannot be followed to the file they lead to, and some
files are not read at all. What was found is still stated as measured. That
something was not found (no file uses this part, no test imports from it,
nothing goes in a circle) is stated only where nothing the map knows of could
hide it. Even then it says `No file here was found to import it.`, and not that
there is none. Otherwise the page says why, a count reads "at least", and a
check that could be wrong is not judged, which is neither passed nor failed:

```
12 imports could not be followed, so connections may be missing.
Vue files, files of more than 1 MB are not read, so connections may be missing.
Not judged: circles, modules without tests. Something that could not be read or followed could hide it.
```

**What is read as an import.** In TypeScript and JavaScript, beside `import`,
`export … from`, `import()` and `require()`, these count too, where the path
is written out in them:

- `new URL('./job.ts', import.meta.url)`, where it names a source file;
- the calls of Jest and Vitest that load a module, such as `jest.mock`,
  `jest.requireActual` and `vi.importActual`, and `mock.module` of Node's own
  test runner, also through the context of a test (`t.mock.module`);
- `/// <reference path="…" />` at the top of a file.

**When an import is settled.** Only where exactly one file of yours fits it, or
where it is known to lead outside. In TypeScript and JavaScript that is a module of
Node, one written without `node:` only where no file or folder of yours has its
name, or a dependency that a `package.json` lists and that is no package of your
own. For Python it is said below. The name of a package of your own leads to
what its `package.json` gives in `exports`, or else in `main`; its `index` file is looked for only where it gives neither, and is
not settled on where `types`, `typings` or `module` names another file of yours. A
path into built output (`dist/`, `build/`, `out/`) leads to the same path under
`src/`. An import without an extension, such as `./order`, leads to neither file
where it fits both one whose ending has to be written out, such as `order.mjs`,
and the `index` file of a folder `order`. The same holds in a JavaScript file for
`order.ts` beside a folder whose `index` file is JavaScript. Any other import
draws no connection, and every file it could mean is in doubt.

**Where a module of Python is looked for.** `from common.log import x` is looked
for in the folder of the file that says it, in every folder above that one up to
the top of the application, and in a folder `src` in each of them. It is settled
where all of these together hold exactly one file that fits. With both
`common/log.py` and `backend/common/log.py`, an import in `backend/api/main.py`
could mean either, so both are in doubt. A folder that holds an `__init__.py` is a
package, and Python does not look for a bare name inside one. So where the only
file that fits stands inside a package, as `app/log.py` does in a
package `app` for `import log`, the import is not settled either; the top of
the application does not count as a package here. A relative import, such as
`from .log import x`, is looked for only where its dots lead.

**Modules that come with Python, and dependencies.** An import of a module that is
built into the interpreter or frozen into it on every platform, such as `sys`,
`time`, `os` or `io`, always leads outside, even where a file of yours has its name.
Any other module that comes with Python 3.13, such as `queue`, is never settled on a
file of yours. The import is in doubt where a file or folder of Python here has the
first part of its name, and leads outside where none has.

Python has a module of its own by that name, and which of the two it takes is not
something the map can know:

- It depends on the build of Python. `math` is built into the interpreter on Windows,
  and not in the Linux image of Python 3.13. So a `math.py` of yours is never loaded
  on the one, and can be on the other.
- It depends on the folder that Python looks in first: that of the script that is run
  or, with `python -m`, the one it is started in.

So `import queue` is not settled even in a `main.py` beside a `queue.py`. A `.pyi` file
with such a name leaves the import in doubt too, though Python never loads one.

Only the first part of the name counts: `import logging.handlers` puts in doubt each
`logging.py` and the Python files below each folder `logging`, and no others.
`from unittest.mock import patch` leads outside, even beside a `mock.py`, where no
file or folder of Python here is named `unittest`.

A relative import is not held to this. An import of any other name leads outside
where no part of the name is that of a file or folder of Python here. The
dependencies that a Python project lists are not read. So
`import redis` in `backend/app.py` is taken as `backend/redis.py` where that is
the only file that fits and `backend` is no package, even if the installed `redis`
is meant.

These imports are not followed:

| In                     | What cannot be followed                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, JavaScript | A path alias such as `@/orders`, or any other path set in `tsconfig.json`. A package of your own where its `package.json` does not lead to one file: its `exports` name different files for different conditions, or give that path only by a pattern such as `./*`, its entry is built output whose source is not at the same path under `src/`, or two packages have its name |
| Java, Kotlin           | An import that ends in `*`. Files of one package use each other with no import at all, so a part is in doubt where another file of the package stands outside it                                                                                                                                                                                                                |
| Python                 | `from app import orders` is followed to `app/__init__.py`, though it may mean the file `app/orders.py`                                                                                                                                                                                                                                                                          |
| C#, Go, Rust           | One file can use another with no import that can be followed, so a part with such a file is always in doubt                                                                                                                                                                                                                                                                     |
| Zig, Rust              | A test can stand in the source file itself, so a module that no test file imports from is not judged                                                                                                                                                                                                                                                                            |

These files are not read, and the map names them where they could import
something of the part you look at:

- Vue, Svelte, Astro and MDX files, for TypeScript and JavaScript;
- Jupyter notebooks, for Python, and Groovy and Scala files, for Java and
  Kotlin;
- files of more than 1 MB: they are on the map, but their imports are not read;
- files that take too long to read, which is more than 5 seconds for one file: they
  are on the map, but their imports are not read. Such a file is tried again once it
  changes, or at once with `lilcaddie index --full`, which reads every file again;
- files whose brackets are nested more than 1,000 levels deep, those in strings and
  comments counted too: they are treated, and named on the map, as files that take
  too long to read;
- files of a language whose grammar is missing from your installation: they are
  on the map, but their imports are not read;
- files past the first 50,000, which are not on the map;
- in an application that is not in git, source in folders named `bin`, `build`,
  `out`, `target`, `obj` or `coverage`, which is not on the map. Those are names
  of built output, and people keep source in them too. The map calls them `files
in folders named like built output, such as bin and build`. A coverage report
  holds scripts and pages, so one in such a folder puts your JavaScript and
  TypeScript in doubt: delete the report and run `lilcaddie index`, or keep the
  application in git, where these folders are read, except for what git ignores.

An index made by an earlier lilcaddie may not say which files it did not read.
Everything on the map is then in doubt until you run `lilcaddie index`. Where
the source was never indexed, the map names that command and shows nothing else.

The 5 seconds are for one file, so the time of several slow files adds up, and
nothing is kept until every file is read: a refresh that is cut off before then
starts from the beginning the next time. A hook can be the first to build the index,
and a harness waits only so long for a hook, as OpenCode does for 30 seconds. Where
you have such files, run `lilcaddie index` once yourself.

A file of more than 1 MB still has its lines counted, up to 20 MB. The length of
a larger one is not known, so `long files` is then among what was not judged.

**A file that crashes the parser.** The limit of 1,000 levels is there because the
parser of JavaScript and TypeScript crashes on some patterns nested a little over
2,000 deep. Should a file crash it all the same, `lilcaddie index`, and every command
that brings the index up to date first, stops with an error that names the file, and
the index stays as it was. Keep that file out of what git lists, and start again any
program that goes on running, such as the MCP server: its parser is of no more use.

**A file that could not be read**, as one that another program has locked, is counted
in the answer of `lilcaddie index`. It is tried again at the next refresh.

These are missed without the map saying so:

- an import whose path is worked out while the program runs, and a file that a
  framework finds by its place or by a name in a configuration file;
- an import in a passage of source the code map could not make sense of, or in a
  kind of file not named above;
- what comes after the first 5,000 definitions or the first 20,000 uses in one
  file, imports counted among the uses, as in a very large generated file;
- a file named to `require.resolve`, `import.meta.resolve`,
  `import.meta.glob`, `require.context` or Python's `importlib`;
- a file named to `new Worker`, `new SharedWorker` or `importScripts` as plain
  text: such a path starts from the page or the working folder, not from the
  file. Written as `new Worker(new URL('./job.js', import.meta.url))`, it is
  followed;
- a type named in a JSDoc comment, as in `@type {import('./order').Order}`;
- outside git, source in a folder named `dist` or in the folder of a tool, such
  as `.gradle`;
- a class or function of Java or Kotlin written with its whole name in the code,
  as in `new com.shop.Order()`, with no import;
- a module of Zig that the build file gives a name no file or folder of yours
  has;
- in a page, a file named anywhere but in `src` or `href`, and a link to a file
  that was not found;
- a name that `tsconfig.json` leads to a file of yours, where a manifest also
  lists it as a dependency.

**Filling in what is missing.** Where a part has no explanation, the page
shows the command that proposes one. Put your own words after `--text`:

```sh
lilcaddie map propose explanation module:src/store --text "Keeps the orders."
lilcaddie map proposals       # what waits for you, with the command for each
lilcaddie approve <id>        # show it on the map
```

An agent does the same with `map_propose`. A proposal is not on the map until a
person approves it: until then the map says only how many wait. You can also
read what waits at the top of the application's own architecture page, with an
**Approve** and a **Reject** button beside each text; the home page and the Inbox
say when there is any. One proposal at
a time can wait on a subject, with at most 2,000 characters of text. When a
file it describes changes later, approved text is marked as possibly out of
date. The explanation of the whole application is marked so only when its
packages, or what they import from each other, change. An agent's reading of a rule is marked so also when the rule's own text
changes. Readings you approved before lilcaddie compared that text are all
marked so, until you approve a new one. If the record of an approved text is
damaged, the map is refused and says which one. Propose the same subject again:
once you approve it, the new text replaces the damaged one.

**The rules** are read from your own files: `AGENTS.md`, `CLAUDE.md`,
`GEMINI.md`, `.github/copilot-instructions.md`, `CONTRIBUTING.md` and the
standards documents they name, with the controls of the
[rule packs](#holding-work-to-published-standards) the project has taken up.
`lilcaddie map check`, or an agent's `map_check`, finds out which hold. It
runs the project's own lint and typecheck commands, each only where a rule
says that it enforces it (`Enforced by: lint`) and each for at most ten
minutes, and records the result of each rule with the time:

| State       | When                                                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Broken      | A command's output names the rule in square brackets with a place, or without one where the command failed; or the last standards gate failed it; or an approved reading says so       |
| Met         | Only commands enforce the rule, each of them ended without an error and none named it, and each tool the rule names was seen among what they run; or the last standards gate passed it |
| Not checked | Anything else. An agent's reading that a rule is met is shown, and does not count as a check                                                                                           |

The map reads at most 20 rules files, each up to 512 KB, and the first 5,000 rules
in them. It looks for the first 200 documents that one instruction file names. Rule
packs are read up to 1 MB each and 10 MB together, 50 files at most. What is left out
is named above the list of rules, but for a document that a text names and that is
not there, or lies outside the project.

**Have your lint print the rule's id in square brackets**, as in `src/a.ts:12
[D1] …`. Only an id in brackets can be shown as broken, with its file and line.
The place is read from the same line, a line below the message, or the name of
the file above it. An id that the output names in any other way, as in `see
D1`, or in brackets with no place while the command ended without an error, is
not passed over: the rule is then neither broken nor met. It stays not checked,
and the map says `Lint names it in its output, but where could not be read, so
it counts as neither broken nor met.`

The same holds for a check that the rule's text names, such as
`no-explicit-any`: where the output names it, the rule is not met. A name of a
single word, such as `eqeqeq`, could be an ordinary word, so it counts only
where the text makes clear that it is a check: it stands alone, or the sentence
names the command and has the name in brackets, as in ``lint (`eqeqeq`)``, or
speaks of a check or a rule.

**A rule that names a tool is judged only where the command runs that tool.**
General words, such as "lint", "typecheck" or "compiler", stand for whatever
command the project has. A tool called by its name, such as `eslint`, `clippy`,
`mypy` or `tsc`, has to be seen: in the command itself, in a script of the root's
`package.json` that it runs, or in the scripts of the packages where it hands on
to them with `turbo`, `nx`, `lerna`, `pnpm -r` or `npm --workspaces`. If the tool
is seen only in the packages, it has to be seen in **every** package that has a
script the command hands on to: with `turbo run lint`, one package whose `lint`
does not run `eslint` is a package that `eslint` does not check. A package with no
such script does not count. Where the tool is not seen, a clean run leaves the rule not checked, and the map says why: `clippy was not seen
among what the lint command runs, so the rule does not count as met.` A tool
started through `yarn workspaces` or `pnpm --filter`, or by a wrapper such as
`vue-tsc`, is not seen, so a command never meets such a rule. Write "lint" or
"typecheck" in the rule instead. Text that is struck out (`~~…~~`) enforces
nothing.

**A rule that a command covers only in part is never met by that command
alone.** That is so where its text, from the paragraph that says what enforces
it onwards:

- names anything besides the commands: a review, a person, a test;
- limits the command, with a word such as "only", "half", "most" or "except";
- names a folder in brackets after the command, as in ``lint (`packages/core`)``.

What follows `**Why:**` is not counted. When the command finds nothing, such a
rule stays not checked, and the map says why: `Lint found nothing. Its text
names something else that enforces it too, so it does not count as met.` One gap
is known: a single plain word in brackets, as in ``lint (`core`)``, is taken for
the name of a lint rule and not for a folder, so that rule can count as met.

A command that timed out, could not be run or printed more than about 64,000
characters proves no rule met either. Only the end of a longer output is kept,
and a broken rule could be named in the rest.

**A result is marked as out of date** once something it rests on has changed
since. For every result that is the source on the map. For a command's result it
is also:

- the rules files;
- the command, and the text of every `package.json` script it may rest on;
- the usual configuration files of linters and type checkers, such as
  `eslint.config.js`, `.oxlintrc.json`, `tsconfig.json`, `pyproject.toml` and
  `.editorconfig`, in the root and in the folder of each package that has a
  `package.json`.

Which scripts a command may rest on depends on what kind of command it is:

- **It starts one script of its own package and does nothing else**, as in
  `npm run code`, `yarn run code` or `node --run code`. Without `run` that holds only
  for `test` and `start`, and only with npm, pnpm and yarn, as in `npm test`: any other
  name may be a command of the package manager itself, as in `npm ci`. It rests on that
  script and on its `pre` and `post` script, such as `precode`. The commands in those are
  looked at in the same way. Where something is handed to the script after a `--`, as in
  `npm run code -- --fix`, this holds only if neither that nor the script itself starts
  a script, since what is handed on can change which one is started.
- **It starts no script**, as in `eslint src` or `npx eslint src`. It rests on none.
  That is so only where it names no package manager and no runner of scripts or
  tasks, such as `turbo`, `nx` or `run-s`, and where no word in it is, or as a
  pattern could stand for, the name of a script of any package. A name that is only
  a part of a path, a file or an option, as in `src/lint`, does not count.
- **Any other command** rests on **every** script of **every** `package.json` that the
  code map found, up to 2,000 of them, also of a package that is no member of the
  workspace. So do `turbo run lint`, `pnpm --filter api lint`, `yarn code` and
  `npm run code --silent`, and every command on a line that changes the folder, as in
  `cd website && npm run lint`.

So a change to a script that does not run can mark a result too. That is meant: a
result that is marked too often costs you another check, and one that is shown as
current too long is untrue.

Nothing else is looked at. Where a configuration extends a file that is not one of
these, or the command starts a shell script or a Makefile, a change to that file
marks nothing: run `lilcaddie map check` again after one. The check decides no
gate.

The check runs the project's own commands, so `lilcaddie map check` and an
agent's `map_check` run nothing until you have run
[`lilcaddie trust`](#agreeing-to-what-a-repository-would-run), also in a
repository that defines nothing under `.lilcaddie/`. The MCP server in the
sandbox (`lilcaddie sandbox mcp`) runs `map_check` once you have agreed on
your own machine: it asks that machine before the check, and the machine looks
again before each command. If it refuses one, the check ends with an error and
records nothing.

The page does not index the source. It says when that was last done, and
`lilcaddie index` does it again.

**Keep at most five tabs of one dashboard open in a browser.** Each holds a
connection for as long as it is open, and browsers allow six to one address:
with six tabs open, a page waits for its answer until you close one.

### After upgrading lilcaddie

Close your harness sessions and the viewer first: they run the installed
package, and on Windows a running copy holds its files. Then take the newest
version:

```sh
npm install -g lilcaddie@latest
```

From a clone, one command in the clone pulls, installs what changed and builds
again; the launchers `lilcaddie install` wrote run that build, so `lilcaddie`
is the new version as soon as it has built:

```sh
mise run update   # without mise: git pull, pnpm install, pnpm build
```

Then, in each repository you set up:

```sh
lilcaddie update
```

brings a repository set up with an earlier lilcaddie in line with this one,
and your own installation with it, if you have one. It
rewrites lilcaddie's MCP entry and its own hooks (adding any that are new),
wherever they are and nowhere new,
adds new files of the flows you have installed, writes skills and commands
out again, refreshes the code map and the application profile, and brings
its block in each context file up to date (`--no-context-files` leaves
those alone). It never replaces a file you changed:
where a flow's files differ from this version's, it says so and names the
command that takes the new version deliberately. It does not turn hooks on
where `setup --no-hooks` left them out. It also adds the `onboard` flow to a
project set up before that flow existed, and brings the commands
`agents.toml` declares up to date. A flow installed without a scanner is taken as
current and stays without it; `update` says which.

A repository's record is brought up to date by itself, the first time a
new lilcaddie opens it. The version that lets a piece of work name where
it came from adds three columns to the queue's table, `work_items`, once.
Nothing in the record is rewritten, and every piece already there reads as
local. It cannot be undone for that record. **An older lilcaddie opening a
record a newer one has brought up to date has not been tried.**

A loop file whose `onFail` sends a failed phase on to a later phase is
refused from the version that shows what a run rested on: until it is
changed, every command in that repository stops with
`E_INVALID_DEFINITION`, naming the phase and the phase it would go to.
Change that `goto` to the phase itself or an earlier one, or use
`"then": "escalate"`. A run already working under the loop is then held to
a changed definition, and stops with `E_DRIFT`. `lilcaddie repin` does not
accept a changed loop file: end the run with `lilcaddie abort` and start
another. Finish or end such runs before you change the file.

`setup` is safe to run again: it never replaces a project, a file it did not
write, or a setting that is already right. It works the same on Windows,
macOS and Linux; the paths it writes use forward slashes, which every shell a
harness might use accepts.

The settings it writes name the installed package, or the clone, by its full
path, so they suit your machine. In your own settings that is as it
should be. With `--project` they are in the repository: review them before
committing.

## Your first run

Once the repository is set up and you have run `lilcaddie trust`, say what you
want changed. You do not name a flow:

```sh
lilcaddie start --goal "Emails with a plus sign cannot log in"
```

With no loop named, `start` begins `quick` and says so:

```
No loop was named: starting `quick`, the short flow for a small change. For larger work, name the loop: lilcaddie start <loop>
```

Then open the repository in your harness and run `/lilcaddie-next`. The agent
does each phase and asks lilcaddie to advance. You can also start from the
harness, with `/lilcaddie-quick <the change>`. The last phase waits for
`lilcaddie approve`, which only you can type.

`quick` is for a change of at most ten files. When the work is larger, name
the flow that fits it:

| The change                                                                | Start it with                                  |
| ------------------------------------------------------------------------- | ---------------------------------------------- |
| At most ten files                                                         | `lilcaddie start --goal "<what to change>"`    |
| At most 25 files                                                          | `lilcaddie start task --goal "<the change>"`   |
| Larger, or with a dependency, a migration, a deployment or a secret in it | `lilcaddie start feature --goal "<your idea>"` |

`task` is not installed by `init` or `setup`: `lilcaddie flow install task`
adds it. [Flows](#flows) says what each of the three does.

Where the project has no `quick` loop, as in one set up before `init`
installed it, `start` with no loop named refuses. It says how to install
`quick`, or to name one of the project's loops. `setup`, run in such a
project, prints the command that installs `quick` before the step that
starts with a goal. A bare `lilcaddie start`, with neither a loop nor
`--goal`, is refused as a usage error and starts nothing.

## Your first loop

To see how a gate judges a phase, run the example loop by hand. If you ran
`lilcaddie setup`, you already have it. Otherwise:

```sh
lilcaddie init
```

This creates `.lilcaddie/loops/example.json`, a loop with one phase whose exit
gate is "evidence of kind `done` was recorded". It also creates a report
template, JSON Schemas so your editor can check loop files, and a
`.gitignore` that keeps the store out of git. It also installs the `quick`,
`feature` and `onboard` flows, with the test command of `quick` and `feature`
taken from your manifests where they name one. A security scanner that is not
on your machine is left out of them, and `init` says so.

```sh
lilcaddie start example --goal "Try lilcaddie"
lilcaddie advance
```

`advance` evaluates the gates. Nothing has been recorded, so it answers
"not yet" and exits with code 2:

```
retry: Gates failed (attempt 1 of 4).
✗ evidence:done — Found 0 "done" evidence record(s) in this phase; 1 required. ...
```

Record the evidence, and advance again:

```sh
lilcaddie evidence add done "Ran the example by hand"
lilcaddie advance
```

```
completed: All exit gates of the final phase passed.
```

The run also rendered a report from what was recorded, at
`.lilcaddie/reports/<run-id>.md`. Everything that happened is in the ledger:

```sh
lilcaddie ledger query
lilcaddie ledger verify
```

That is the whole model. An agent does the same thing through MCP tools
instead of a terminal: it reads the status, does the phase, records what it
observed, and asks to advance. lilcaddie, not the agent, decides whether the
phase is finished.

## How it works

```
   you                      an agent harness
    │                        │            │
    │ terminal               │ MCP        │ lifecycle hooks
    ▼                        ▼            ▼
┌─────────┐          ┌─────────────┐  ┌──────────────────┐
│ lilcaddie │          │ lilcaddie-mcp │  │ lilcaddie hook ... │
│ apps/cli│          │  apps/mcp   │  │ packages/harness │
└────┬────┘          └──────┬──────┘  └────────┬─────────┘
     └──────────────────────┼──────────────────┘
                            ▼
                 ┌─────────────────────┐      .lilcaddie/loops/*.json
                 │   @lilcaddie/core     │ ◄──  .lilcaddie/orchestrator.json
                 │                     │      .lilcaddie/artifacts/*
                 │  project  → engine  │      .lilcaddie/config.json
                 │  loop · orchestrator│
                 │  memory · artifact  │
                 └──────────┬──────────┘
                            ▼
                 ┌─────────────────────┐
                 │ .lilcaddie/state/     │   one SQLite file:
                 │   lilcaddie.db        │   an append-only, hash-chained ledger
                 └─────────────────────┘   plus tables for the current state
```

Three thin interfaces sit over one engine, and a viewer
(`lilcaddie view`) reads it; its buttons that approve, reject, end a run and
agree to definitions call the same engine operations the commands of the same
names call. It can also stop sandbox containers and clear what the sandbox
left in Docker. None of them holds state: each command, tool
call, hook or page request opens the project, does one thing and closes it.

### The words

| Word             | Meaning                                                                      |
| ---------------- | ---------------------------------------------------------------------------- |
| **Loop**         | A named sequence of phases, defined in a JSON file                           |
| **Phase**        | One step: instructions, exit gates, outputs to record, paths to protect      |
| **Gate**         | A deterministic check. Pass or fail, plus a message written as a prompt      |
| **Run**          | One execution of a loop                                                      |
| **Policy**       | What happens after gates are judged: advance, retry, goto, escalate, abort   |
| **Evidence**     | Something the agent observed and recorded: a test run, a measurement         |
| **Output**       | A typed value a phase must record. Routing reads these                       |
| **Decision**     | A recorded choice. Reversible ones apply; irreversible ones wait for a human |
| **Orchestrator** | Rules that choose the next loop from recorded facts                          |
| **Cursor**       | The one pointer to "where are we"                                            |
| **Artifact**     | A file rendered from the ledger                                              |
| **Memory**       | A lesson kept for future sessions, in any harness                            |
| **Ledger**       | The append-only record of every state change                                 |

### What happens when an agent asks to advance

```
agent calls loop_advance
  │
  1. open the project           read and validate .lilcaddie/*.json, open the store
  2. render the phase's artifacts
  3. evaluate every gate        commands run here; nothing is written yet
  4. the policy decides         a pure function of the results and the budgets
  5. one transaction            gate results + the decision + the move,
  │                             each as a ledger event with its table row;
  │                             if another process moved the run first, nothing is written
  6. answer the agent           the new status: what to do now, or why it is not done
  7. record the call            in the activity record, including if it failed
```

Each folder of the code has a README that explains its part in detail; start
from [`docs/README.md`](README.md).

## Flows

A flow is a ready-made way of working: a loop, the gates that judge each
phase, one skill per phase telling the agent exactly what to do, the commands
that start it, and a report template. lilcaddie ships eighteen. `lilcaddie init`
installs `quick`, `feature` and `onboard`; install the others when you want them:

```sh
lilcaddie flow list
lilcaddie flow install bug --set test_command="pnpm test"
```

| Flow                 | For                                                                                                                  | Phases                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quick`              | A small change: at most ten files, and no dependency, migration, deployment or secret file                           | a one-page plan → the change and its tests → scanners and a re-read of the diff → approval                                                                                                                                                                                                                                                                                        |
| `task`               | A change too large for `quick` that does not need `feature`: at most 25 files, and none of the files `quick` refuses | spec → plan → tests, written first → build → code review by a separate session → scanners and integration tests → shipping approval                                                                                                                                                                                                                                               |
| `feature`            | Building something new, from an idea. No limit on its size                                                           | idea → spec → investigate → research → impact → plan → architecture → plan audit → tests → build → run tests → code review → security → accessibility → verify → audit → shipping approval                                                                                                                                                                                        |
| `bug`                | Fixing something broken                                                                                              | report → reproduce (a failing test) → root cause → plan → fix → run tests → code review → security → accessibility → verify → audit → shipping approval                                                                                                                                                                                                                           |
| `incident`           | An outage, or a failure nobody can explain yet                                                                       | triage → contain (only while it is still happening) → evidence → hypotheses, tested until one is left → reproduce (a failing test) → root cause → fix → verify → postmortem and approval                                                                                                                                                                                          |
| `migration`          | Moving to another library, framework or version, behaviour unchanged                                                 | scope → investigate → research → impact → safety net → mutation testing → plan → plan audit → migrate → re-test and re-score → code review → security → accessibility → parity check → audit → shipping approval                                                                                                                                                                  |
| `tech-debt`          | Restructuring code, behaviour unchanged                                                                              | the same as `migration`, with a refactor phase and a measured "done"                                                                                                                                                                                                                                                                                                              |
| `product-idea`       | Deciding whether an idea is worth building                                                                           | idea → problem → market research → solution → first version → risks → security and privacy → brief → audit → go / no-go                                                                                                                                                                                                                                                           |
| `security`           | Assessing a codebase by OWASP standards                                                                              | scope and ASVS level → threat model → scans → manual OWASP Top 10 review → findings → remediation plan → regression tests → fix → re-scan → code review → audit → sign-off                                                                                                                                                                                                        |
| `onboard`            | Recording what the application is, for every later session                                                           | survey → write the five notes → a person confirms. Writes memory, no file                                                                                                                                                                                                                                                                                                         |
| `teach`              | Making a cheaper model follow an instruction file as well as a stronger one                                          | benchmark, approved by a person → the teacher model is measured → rewrite the instructions until the student model scores the same → measured again → approval                                                                                                                                                                                                                    |
| `tune`               | Making a loop's instructions or a skill better, by measurement                                                       | cases, approved by a person → an agent does them again with the text as it stands → one proposed change at a time, each measured → approval, and you put the change in place                                                                                                                                                                                                      |
| `perf`               | Making one algorithm faster, by measurement                                                                          | constraints written down → a brute-force reference, checked against the code as it stands and then frozen → a proven reduction, written as a candidate beside the original → worst cases → lilcaddie times the two in paired trials, with the original against itself as the control → the candidate put in place exactly as timed → approval                                     |
| `spike`              | Finding out whether new work can be done, and what it would cost, before building it                                 | numbered questions → how the code works today → research → experiments with real output → impact analysis → findings with a verdict → you decide. Changes no application code                                                                                                                                                                                                     |
| `testing`            | A test suite that is flaky, slow, badly shaped or not trusted                                                        | counted by level → flaky tests found by repeated runs and diagnosed → each cause fixed, and lilcaddie runs the suite five times → the pyramid and Arrange, Act, Assert → tests from real-world scenarios that look for unknown defects → an adversarial review that breaks the code on purpose → each hole closed → five steady runs → approval. Fixes tests, not the application |
| `pr-sync`            | A pull request with review comments, conflicts, or both                                                              | every comment and conflict listed → the base merged in and each conflict resolved → each comment investigated → fixes, and a reply drafted for each → your approval → push, replies posted, checks seen through                                                                                                                                                                   |
| `agent-instructions` | Writing or refining the instructions coding agents work from (`AGENTS.md` and what it points to)                     | the project surveyed → official sources for the versions it uses → numbered rules and decision trees → your approval → the instruction files, conventions and templates written, and the verify command run → an audit against the approved rules → approval. Changes no source code                                                                                              |
| `bind`               | Binding the rule packs to your framework, so that its code can be held to published standards                        | the framework surveyed → a binding drafted, each concept's check proven on good and bad samples → your approval of the binding and of the run. Changes no source code but the adapter                                                                                                                                                                                             |

The first three are sized to the change. `quick` and `task` each have a gate,
`change-size`, that counts the files changed since the run began and stops
the run when there are too many, or when one of them is a dependency,
migration, deployment or secret file, or is under `.lilcaddie/` or
`.github/`. `feature` has no such gate. `lilcaddie start --goal "<what to
change>"`, with no flow named, starts `quick`. `task` and `feature` are
started by name. lilcaddie does not move a run from one flow to a larger one:
when a change outgrows its flow the gate stops the run, and you end that run
and start the larger flow. [A small change](#a-small-change) and
[A change of middle size](#a-change-of-middle-size) have the detail.

The specification phase of `feature` includes a clarifying step. The agent
reads its draft once for each of eight things (behaviour in scope, terms and
data, what a person sees, limits, failure cases, who may do it, other systems,
how done is recognised), takes a default where one is reasonable, and asks you
at most three questions, one at a time, each with lettered answers and the one
it recommends. What was asked and answered is written under "Clarifications" in
`spec.md`. In a run nobody is watching, it records the answer it would
recommend as "not confirmed by a person" and carries on. The gate
`spec-clarified` refuses the phase until that record names every category and
every question in it has an answer. It checks that the record is complete; it
cannot check that the reading behind it was done.

The code review of `feature`, `task`, `bug`, `migration` and `tech-debt` is done in two
stages, in order. First, under "Spec compliance" in `review.md`, the reviewer
answers every criterion of the run (`AC-` in `spec.md` or `bug.md`, `B-` in
`scope.md`) with `met` or `not met` and where in the code. Only if every
criterion is met does it judge code quality, under "Code quality"; otherwise it
writes "Not reviewed" there and the work goes back. The gate `spec-compliance`
refuses the review while a criterion is unanswered or not met, or when code
quality was skipped although every criterion was met, and names each
criterion. It reads what the reviewer wrote; it cannot check that the code
named really does what the line says.

The code review and the final audit of `feature` are made by a session that
did not build the work, from instructions lilcaddie writes itself. In each of
those phases the building agent calls `instructions_issue` (or runs
`lilcaddie instructions issue`). lilcaddie writes a file under
`.lilcaddie/reports/<run>/` holding the review's rules and form, the whole
specification, and git's text of the change since the run began. Nothing goes
in from the goal, the plan, the architecture, the evidence, the decisions or the
memory, and the feature's own folder is left out of the change. A new file
reached through a link out of the repository is named, never read. If the
change is longer than 200,000 characters, the file lists the changed files
instead (the first 2,000 of them, and a count of the rest), with the commit
the work began at to read each difference from. Like every file lilcaddie
writes, the instructions end their lines with LF, so a change to line endings
alone does not show in their text; the gate still tells it apart. The specification
and the change sit inside tags that carry the fingerprint, so nothing in them
can close the tags and pass for instructions. The answer gives the file's path
and a fingerprint, not the text, because the text can be longer than a tool's
answer. The agent gives the file, unchanged, to a fresh subagent or session,
which writes `review.md` or `audit.md`. The phase's `instructed` gate passes
only when that document carries the line `Instructions: <fingerprint>` for
instructions issued in this visit, their file is unedited, and the
specification and the change still match them. Asked for again in the same
visit with nothing changed, the instructions are the same and nothing new is
recorded; in a later visit to the phase they are recorded again for it. Past
the first 4,000 new or changed files, lilcaddie names a file without looking
at it, so a change inside such a file does not change the fingerprint.

lilcaddie cannot see the reviewing session. It can tell that the review names
instructions it issued for the work as it stands. It cannot tell whether the
building agent added a note when it handed them over, or reviewed the work
itself. `lilcaddie instructions show --run <run>` prints exactly what a
reviewer was given: from the recorded data while the template is unchanged,
or from the file while it is unedited. The audit's reviewer checks each
criterion against the change: the code that delivers it and the test that
proves it. The building agent passes the audit only once every Critical and
Important finding of the review is resolved. The code review of `task` is
made the same way, from instructions lilcaddie issues, and `task` has no
audit. The other flows' reviews and audits are made by the building agent
itself.

Start one from the terminal by name, `lilcaddie start bug --goal "<what is wrong>"`, or
from your harness after `lilcaddie sync`: `/lilcaddie-feature <idea>` (and
`/lilcaddie-feature-clarify`, to ask more questions about a specification already written), `/lilcaddie-bug`, `/lilcaddie-incident`, `/lilcaddie-migrate`,
`/lilcaddie-tech-debt`, `/lilcaddie-product-idea`, `/lilcaddie-security`, `/lilcaddie-onboard`, `/lilcaddie-teach`, `/lilcaddie-tune`, `/lilcaddie-perf`, `/lilcaddie-spike`, `/lilcaddie-testing`, `/lilcaddie-pr-sync`, `/lilcaddie-agent-instructions`, `/lilcaddie-quick`, `/lilcaddie-task`, `/lilcaddie-bind`. `/lilcaddie-next`,
`/lilcaddie-status` and `/lilcaddie-audit` work with any of them, `/lilcaddie-visual`
reviews a screen from screenshots with or without a run, and `/lilcaddie-create`
helps you write a loop of your own. `/lilcaddie-view` opens the dashboard in your
browser (read-only, for as long as the session lasts; for its buttons, type
`lilcaddie view` in a terminal of your own), and `/lilcaddie-brief`,
`/lilcaddie-report` and `/lilcaddie-doctor` have the agent run `lilcaddie brief`,
`report` and `doctor` and give you what they say. A command only a person may
run, such as `approve` or `trust`, has no slash command: the agent may not run
it. Every one of the flow and run commands above asks lilcaddie what the application is (`app_context`) before it acts.

Every command and skill lilcaddie ships is named `lilcaddie-<name>`, so none of
them takes a name you or another tool already use: a flow's skills are
`lilcaddie-<flow>-<phase>` (`lilcaddie-feature-spec`). Loops keep their plain
names (`lilcaddie start feature`), and so does anything you write yourself. A
project set up before the prefix still has the earlier names (`/feature`,
`/loop-next`): `lilcaddie update` says so for each flow, and
`lilcaddie flow install <flow> --force` followed by `lilcaddie sync` replaces
them. `--force` replaces loops and gates that are already here, so it is
yours to run: it needs a terminal, as the human-only commands do, and an
agent's shell has none. A value given with `--set` is written into a gate's
code as a value: it cannot end the string it is put into.

Every run writes its documents into its own folder, `docs/<area>/<slug>/`
(`docs/features/csv-export/`, `docs/bugs/...`), and every phase ends at a gate
that checks those documents and the code, not the agent's word:

- **Documents are complete and agree.** Each has required sections. Numbered
  items carry through: every acceptance criterion (`AC-1`) must appear in the
  plan, the tests and the audit; every research option (`OPT-1`) must be
  chosen or rejected in the architecture; every threat (`TM-1`) must be
  answered in the security findings.
- **The design is drawn.** In the `feature` flow the architecture phase also
  writes `design.md`: what the work does, its parts and how one request
  flows, in plain words, with at least one Mermaid diagram. A gate refuses
  it without a diagram. The final audit brings it up to what was built and
  adds "What was built"; a gate refuses the audit without that section. The
  other flows do not write one.
- **Work is isolated per file.** The plan groups tasks into work units, each
  owning its files, and a gate refuses a plan where two units share a file.
  Where the harness has subagents, the build phase gives each unit to its own
  subagent, restricted to that unit's files.
- **Tests come first, and must fail first.** The test phase passes only when
  the new tests fail, because the feature does not exist yet; the build phase
  cannot edit them; the next phase requires the whole suite to pass.
- **Migrations and refactors are guarded by mutation testing.** Before
  anything moves, tests pin today's behaviour and must pass, and a mutation
  score of at least 80% proves they would notice the code going wrong. After
  the change the score may not drop.
- **Security is checked where code changes.** `feature`, `bug`, `migration`
  and `tech-debt` have a security phase, which reviews the change against all
  ten OWASP Top 10:2025 categories and runs Semgrep, Trivy and Gitleaks, which
  must come back clean. `quick` and `task` run the same three scanners in their
  `check` phase. `product-idea` lists the data, the privacy duties and the
  abuse cases before a brief is written.
- **A human decides the end.** Every flow finishes with an approval only a
  person can give.

The skills are strict: each has the same seven parts (read first, write,
steps, MUST, MUST NOT, when to stop and ask, and exactly what the gate
checks), so an agent always knows what is required and where to look.

### A small change

The seventeen phases of `feature` are right for a feature and too much for a
one-line fix. `quick` is the short path. `init` and `setup` install it in a
new project, and `start` begins it when no loop is named:

```sh
lilcaddie start --goal "Emails with a plus sign cannot log in"   # or /lilcaddie-quick <the change>
```

A project set up before `init` installed it does not have it:
`lilcaddie flow install quick --set test_command="pnpm test"` adds it.

| Phase   | What happens                                                                          | What the gate checks                                                           |
| ------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `plan`  | One page, `docs/changes/<slug>/change.md`: what changes, why, done when, capabilities | The four sections, at least one numbered `AC-1`, and the rules the change owes |
| `build` | The change, and a test for each criterion                                             | The change is small; lilcaddie runs the tests itself                           |
| `check` | The agent reads the diff again as a reviewer                                          | The scanners come back clean; tests still pass; still small                    |
| `ship`  | The agent shows what was done against each criterion                                  | A person's approval                                                            |

It drops the documents, not the checks: the tests, the three scanners, your
invariants and the final approval are all still there. `check` also runs the
`slop-score` gate in observe mode: it reports on the lines the change added,
and blocks nothing.

**The agent does not decide the work is small.** An agent that wanted less
process would say "low risk". So a person chooses this flow, and a gate
measures the change from git (`change-size`): more than ten files, or any
file of a kind that calls for the full process, and the run stops for you.
The gate counts every file changed since the run began, in every phase, not
the files of one phase. A merge or rebase counts too: merge the base branch
into the run's branch while the run is live, and every file the merge brings
in is counted as the run's. git cannot tell a base branch merged in by you
from a branch an agent made to hide an edit, so the gate does not try. Merge
the base branch in after the approval, or, if you merged it during the run,
take the merge back out or end the run and start another from the branch as
it then is. The gate's message says the same, and tells the agent not to
undo a merge itself.

| Stops a quick run                                   | Because                                |
| --------------------------------------------------- | -------------------------------------- |
| More than 10 files changed since the run began      | It is no longer a small change         |
| A manifest or lockfile                              | What gets installed has changed        |
| `migrations/`, `infra/`, `terraform/`, `Dockerfile` | Data or deployment has changed         |
| `.env`, `*.pem`, `*.key`                            | A secret is involved                   |
| `.lilcaddie/`, `.github/`                           | What is run on your behalf has changed |

lilcaddie does not move a stopped run to a larger flow. You end the run
(`lilcaddie abort`) and start `task`, `feature` or `bug` for the work, or the
agent makes the change smaller and leaves the rest for another run. Change
the limit or the list in `.lilcaddie/loops/quick.json` (`maxFiles`,
`sensitive`). `"since": "run"` there makes the gate count every file changed
since the run began, which is what `quick` and `task` set. Left out, or
`"phase"`, the gate counts the files of the phase. Any other value is not
judged, and the gate says to correct it. The gate needs a git repository:
outside one it cannot tell what changed, and says so.

### A change of middle size

Some work is too large for `quick` and does not need the seventeen phases of
`feature`. `task` is the flow between them. It is for work of at most 25
files. `init` and `setup` do not install it, and it is started by name:

```sh
lilcaddie flow install task --set test_command="pnpm test"
lilcaddie start task --goal "Export the orders table as CSV"   # or /lilcaddie-task <the change>
```

| Phase    | What happens                                                                      | What the gate checks                                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spec`   | `docs/tasks/<slug>/spec.md`: what must be true when it is done                    | The required sections, numbered criteria (`AC-1`), and nothing left to clarify                                                                                                            |
| `plan`   | `plan.md`: tasks grouped into work units, each owning its files                   | Every criterion is in the plan; no two units share a file                                                                                                                                 |
| `tests`  | The tests for the criteria, written before the change                             | lilcaddie runs the tests itself, and they fail                                                                                                                                            |
| `build`  | The change. From here on the test files are protected: the agent cannot edit them | At most 25 files since the run began, none of them sensitive; every task done; lilcaddie runs the tests, and they pass                                                                    |
| `review` | A separate session writes `review.md` from instructions lilcaddie issues          | Every criterion answered `met`; the verdict is `approve`; the review names the instructions issued for the work as it is                                                                  |
| `check`  | The scanners and the integration tests are run                                    | Still at most 25 files since the run began, none sensitive; the scanners come back clean; the integration tests pass; for work with a user interface, its visual and accessibility checks |
| `ship`   | The agent shows what was done, with a report                                      | A person's approval                                                                                                                                                                       |

It writes three documents, the spec, the plan and the review, where `feature`
writes more. A review that does not approve sends the work back to the
`tests` phase, and from there to `build`.

The `change-size` gate is the one `quick` has, with a limit of 25 files. It
counts every file changed since the run began, in `build` and again in
`check`, so a file changed after the review is counted too, and it refuses
the same kinds of file as the table above. A merge of the base branch during
the run is counted as in `quick`. The run's own documents in `docs/tasks/` are not
counted. When the work outgrows `task`, the gate stops the run. lilcaddie does
not move it to `feature`: you end the run and start `feature` or `bug`.
Change the limit in `.lilcaddie/loops/task.json` (`maxFiles`). The gate's
`"since": "run"` there is what makes it count from the start of the run.

`task` is built and driven end to end in tests. It has **not been run by a
model**.

### Teaching a cheaper model

The `teach` flow takes an instruction file (a prompt, a skill, an agent
definition) and rewrites it until a cheaper model does the work as well as a
stronger one. The stronger model is the teacher, and its score on a benchmark
is the bar. The cheaper one is the student.

```sh
lilcaddie flow install teach \
  --set teacher_command='claude -p --model claude-fable-5-2 --tools "" < {prompt}' \
  --set student_command='claude -p --model claude-haiku-5-5 --tools "" < {prompt}'
lilcaddie start teach --goal "prompts/support-reply.md"   # or /lilcaddie-teach prompts/support-reply.md
```

1. **Benchmark.** The agent writes `docs/teach/<slug>/bench.json`: the
   instruction file and at least five tasks. A task is scored by a `check`
   command (exit 0 is right) or by a judge model against a `rubric`, out of
   ten. Some tasks are held out. You approve it before anything is run, and
   it cannot change afterwards.
2. **Baseline.** lilcaddie runs the teacher on every task with the
   instructions as they are and records its scores.
3. **Teach.** lilcaddie runs the student. While it is behind, the gate's
   answer is the lesson: each task it lost on, with the student's answer,
   the teacher's, and the judge's reasons. The agent writes what the teacher
   did without being told into the instruction file, as a general rule,
   notes the round in `lessons.md`, and lilcaddie measures again. Eight
   rewrites, then it goes to you.
4. **Confirm.** The student is measured a second time, unchanged. A score
   that does not hold sends the run back.
5. **Approval.** You see both scores and what changed. The file you approve
   is checked to be the one that was measured.

What keeps the result honest:

- **lilcaddie runs the models, not the agent.** A model is a command in the
  loop file. lilcaddie writes the prompt to a file, runs the command once per
  task, and reads the answer; `{prompt}` is that file (`{instructions}` and
  `{input}` hold its two halves, and `{answer}` is where a command may write
  its answer instead of printing it). Any CLI that takes a prompt works, so
  the teacher and the student need not come from the same vendor.
- **Held-out tasks.** The agent is shown only their score, and their answers
  are deleted. Instructions that were fitted to the visible tasks fail there.
- **The student passes when it is within 0.05 of the teacher**, of 1, over
  all tasks, and within 0.10 over the held-out ones, which are few enough
  that one mark from a judge moves them that far. `margin` and
  `heldOutMargin` in `.lilcaddie/loops/teach.json` change that.
- **Nothing recorded can be edited to pass:** the benchmark, the teacher's
  scores and answers, and the final result are protected paths.

`lilcaddie view` has a **Teach** page for a run: the student's score at
every measurement as a line climbing toward the teacher's, each task marked
met or behind, and the instruction file compared line by line with how it
was before, with a marker saying whether the file on disk is the one that
was measured.

It costs model calls: one per task for the teacher, and one per task for the
student on every measurement, plus a judge call for each rubric task. The
default commands run the models with no tools, so a model cannot read the
teacher's answers from the repository. The score is for those tasks and
those two models; it does not show the student is as good in general.

### Tuning what an agent is told

The `tune` flow changes the text lilcaddie shows an agent here, a phase's
instructions in a loop or a skill, only when a measurement says the change
helps. It needs runs that completed, kept as cases. A case can be measured
on only if it records the commit its run began at, which every run started
in a git repository does; `case freeze` says whether it did:

```sh
lilcaddie case freeze r_…            # once for each run worth measuring on
lilcaddie flow install tune
lilcaddie start tune --goal "the build phase of the change loop"   # or /lilcaddie-tune …
```

1. **Cases.** The agent writes `docs/tune/<slug>/tune.json`: at least three
   cases, at least one of them held out. **You approve it**: the cases decide
   what "better" means, and an agent does each of them again many times.
2. **Baseline.** lilcaddie does every case again, three times each, with the
   text as it stands, and records the scores as the bar.
3. **Propose.** The agent reads what the checks said in the replays of the
   cases that are not held out, copies the one file it will reword from
   `.lilcaddie/<path>` to `docs/tune/<slug>/candidate/<path>`, and makes one
   change there. lilcaddie does every case again with that change over the
   definitions. A candidate that does not win is answered with the scores
   and what the failing checks said, and the agent tries a different change,
   four in all.
4. **Ship.** **You approve** the candidate as it was measured, then put it
   in place yourself: `lilcaddie tune apply <slug>`, read the change, and
   `lilcaddie trust`.

What makes the result worth something:

- **Each replay is on a throwaway copy.** `lilcaddie tune replay` copies
  the repository into a temporary folder at the commit the case began at,
  lays the definitions as they are now over it (and the candidate's one
  file over those), and makes that the copy's one commit: none of the
  repository's history is there, so the agent cannot read back how the work
  was done the first time. It starts the case's run there and starts the
  agent command in it. Your checkout, your branch and your record are not
  touched, and the copy is deleted. A replay that is killed leaves its copy
  behind; the next replay removes any that are a day old.
- **What git ignores is not in the copy** unless you name it: installed
  dependencies, a `.env`. `"include": ["node_modules"]` on the two measuring
  gates in `.lilcaddie/loops/tune.json` copies each named path into every
  replay (`--include` on `tune replay`).
- **The run's own gates are the grader, but for a person's approval.**
  Nobody is there to approve in a copy, so approval gates are left out of
  the copy's loops; every other gate judges as it does in a run. lilcaddie
  judges them itself after each round. A replay scores 1 when the run
  completes with no failed evaluation, 1/2 with one, 1/3 with two, and 0
  when it does not complete. Only an evaluation that decided something
  counts, and only a gate that blocks: a look ahead at the next phase's
  gates and a gate in `observe` mode cost nothing.
- **A replay in which the agent command itself failed measures nothing.**
  Where the command exits with anything but 0 or 2, or runs out of time,
  and the run did not complete, the gate stops and says so: a usage limit
  or a login that has run out is not the text's doing, and is not averaged
  in.
- **A candidate is one change to text, and nothing else.** One file, under
  `skills/` or `loops/`, at most 40 lines added or removed; in a loop file
  only the `instructions` of its phases may differ. A candidate that
  touches a gate, a command, an output or the policy is refused before any
  agent is started: those decide what passes, and they are yours.
- **Held-out cases decide.** The candidate wins when it scores at least
  0.05 more than the baseline over the held-out cases and no less over all
  of them. The agent proposing the change is never shown what the held-out
  replays' checks said, so text written to the cases it can read does not
  win.
- **Cost is held.** Where the copy's record holds token readings for both,
  a replay may use at most 10% more with the candidate, averaged over the
  replays that have a reading; the gate says how many had none. Where
  neither has readings, the gate says tokens were not compared; set
  `requireTokens` in `.lilcaddie/loops/tune.json` to refuse a result
  without them. Where one has readings and the other has none, nothing is
  judged.
- **A replay is given the time its rounds need**, an hour at most. A gate
  whose `rounds` and `roundTimeoutMs` could not fit in that says so and
  starts nothing.
- **The agent never edits `.lilcaddie/`.** The change lives under
  `docs/tune/<slug>/candidate/` until you apply it. `tune apply` is yours to
  run. It goes by lilcaddie's own record, not by the files in that folder:
  it refuses unless a run of the tune flow with that slug completed, which
  takes your approval, and its last measurement recorded that candidate
  winning. It also refuses a candidate edited since, and definitions that
  changed since.

The agent that is measured is the command in `agent_command`. By default
that is Claude Code driven in the sandbox, on the copy:
`lilcaddie sandbox run --in-place --state bind --network allow -- lilcaddie drive --rounds 6`.
Use a different model for the session that proposes the changes: a model
reading its own failures tends to explain them away.

It costs agent sessions, not single model calls: every case is done three
times for the baseline and three times for every candidate. Three cases and
two candidates are 27 sessions. The score is for those cases with that
agent; a few cases show what happened, not what will.

### Making an algorithm faster

The `perf` flow takes one function and makes it faster without changing
what it returns. The measurement is lilcaddie's, not the agent's.

```sh
lilcaddie flow install perf
lilcaddie start perf --goal "globMatch in src/match/glob.ts"   # or /lilcaddie-perf …
```

1. **Spec.** The agent writes down every constraint the inputs obey and the
   cost a faster version may have.
2. **Reference.** It writes a brute force over the original definition, a
   generator of legal inputs, and a fixed workload, and names them in
   `docs/perf/<slug>/perf.json`. lilcaddie runs the check on the code as it
   stands, records it as the original, and from then on the reference is
   protected.
3. **Reduce.** The agent proves the condition a faster algorithm rests on
   and writes it as a candidate in a file beside the original. lilcaddie runs
   the check on the candidate.
4. **Worst case.** The agent builds the inputs most likely to break or slow
   the candidate, and keeps each as a case that is checked from then on.
5. **Benchmark.** lilcaddie times 30 trials, each a fresh process for the
   original, the original again, and the candidate, in shuffled order. The
   candidate wins when it is the faster of the pair in 65% of trials, and
   5% faster at the median by more than the original's own two medians
   differ. A candidate that loses is not timed again; the run returns to
   the reduction.
6. **Port.** The candidate's text replaces the original's, byte for byte as
   it was timed. lilcaddie checks that, runs the check again, and runs your
   tests.
7. **Ship.** The agent writes down what worked, what failed and the rules
   it took from them, and you approve.

What to know:

- **lilcaddie times the whole process**, from start to exit, so nothing rests
  on a number a script prints. The workload must be long enough for the
  process starting not to drown it: lilcaddie refuses one under 200 ms.
- **Keep the machine quiet** while the benchmark phase runs.
- **Only time is measured.** Memory is not.
- `pairs`, `margin`, `minWinRate` and `minBenchMs` in
  `.lilcaddie/loops/perf.json` change the thresholds.

### Investigating before you build

The `spike` flow answers a question, not a ticket: can this be done here,
what stands in the way, and what would it touch? It ends in one page of
findings and a verdict, and it builds nothing.

```sh
lilcaddie flow install spike
lilcaddie start spike --goal "Could orders be read offline?"   # or /lilcaddie-spike …
```

1. **Question.** The agent writes what is being considered and the
   questions to answer, numbered `Q-1`, `Q-2`, …, each with the evidence
   that would settle it. From the next phase on that page is protected, so
   the questions cannot be reworded to fit what was found.
2. **Investigation.** How the code the proposal touches works today, from
   the code.
3. **Research.** How others do it and which packages exist, compared with
   their sources, as options `OPT-1`, `OPT-2`, ….
4. **Experiments.** Each question is answered by the cheapest means that
   gives real output: a command that exists, a measurement, or a throwaway
   prototype in `docs/spikes/<slug>/prototype/`. Every question is tried or
   said to be left, with the reason.
5. **Impact analysis.** What building it would touch and could break, and
   a risk of low, medium or high.
6. **Findings.** One page: the answer to every question with its evidence,
   the issues, the size of the work, every option recommended or ruled out,
   and a verdict: `go`, `go-with-changes`, `no-go` or `inconclusive`.
7. **Decide.** The agent shows you the findings and you approve them as the
   record. Whether the work is built is your decision, and a new run.

What to know:

- **A spike changes nothing outside `docs/spikes/`.** Every phase has that
  as its `allow` list, which lilcaddie judges from git: an edit to the
  application fails the phase. It needs a git repository; without one the
  run stops and says so.
- **The prototype is not the start of the build.** It stays in the spike's
  folder as a record of what was tried.
- **A verdict of `no-go` is a result.** The gates check that every question
  and every option is answered, not which way the answer goes.
- **It installs nothing.** A question that can only be answered with a new
  package stops the run for you to decide.

### Making a test suite worth trusting

The `testing` flow works on tests you already have. It finds the ones that
fail now and then and fixes their cause, gives the suite the shape of the
testing pyramid and each test the shape Arrange, Act, Assert, writes new
tests from what really happens to the software, and then attacks the
result. It fixes tests, not the application: a defect it finds is handed
to you.

```sh
lilcaddie flow install testing --set test_command="pnpm test" --set test_report="reports/junit.xml"
lilcaddie start testing --goal "The order tests"   # or /lilcaddie-testing …
```

1. **Survey.** The agent says which tests the run covers and counts them by
   what they really do: unit, integration, end to end, with the time each
   level takes. It changes nothing.
2. **Flaky tests: diagnosis.** It runs the suite repeatedly, each suspect
   alone and in another order, reproduces each flaky test on purpose and
   writes down its cause: time, order and shared state, concurrency,
   randomness, the outside world, or a leak. lilcaddie runs the suite five
   times itself, and the phase passes only when every test it saw change
   is named. Still nothing is changed.
3. **Flaky tests: the fix.** It removes each cause. lilcaddie runs the suite
   five times again: every run must pass, every test must give the same
   result each time, and each test that was flaky must pass under its own
   name, so skipping, renaming or deleting it does not count.
4. **Structure.** Each check moves to the lowest level that can prove it,
   and each test is rewritten as Arrange, Act, Assert: one action, expected
   values written out by hand, nothing a reader needs hidden in a helper.
   Before a check leaves a higher level, the test that replaces it is shown
   to fail on broken code. Every test that is gone is accounted for.
5. **Scenarios.** It gathers situations from the history of fixes, the
   documentation and the data the software meets, numbered `SC-1`, `SC-2`,
   …, and decides what should happen in each from what the software
   promises, before running it. A test that passes is shown able to fail.
   A test that fails because the application is wrong is a defect, `D-1`,
   `D-2`, …: the test stays, marked as expected to fail, and the
   application is not touched.
6. **Adversarial review.** It breaks the code on purpose, one small change
   at a time (`P-1`, `P-2`, …, at least five), and notes whether any test
   noticed. Each break that survives is a weakness, `W-1`, `W-2`, …. lilcaddie
   checks from git that every break was undone and no test was changed.
7. **Strengthen.** Each weakness gets its test, and the break that got
   through is repeated to see it caught.
8. **Verification.** Nothing changes. lilcaddie runs the suite five times
   once more; a test that fails or changes sends the run back to the
   diagnosis. The agent writes what the suite now catches, each defect, and
   what is not done.
9. **Approval.** It shows you the defects first, then the rest. You approve.

What to know:

- **Set `test_report`.** With a report lilcaddie compares each test across its
  runs and names the ones that changed. Without one it has only exit
  codes: it can tell that the suite is flaky, not which test.
- **Five runs, three times.** The diagnosis, the fix and the verification
  each run the whole suite five times. `runs` in
  `.lilcaddie/loops/testing.json` changes that, from 2 to 50. Five runs
  find a test that fails often; one that fails once in a hundred needs
  more, or the agent's own runs.
- **Keep what the tests write out of git.** Four phases may change nothing
  outside `docs/testing/`, judged from git: a report, a coverage folder or
  a snapshot the test command writes must be in `.gitignore`.
- **A defect is a result, not a task.** Each one is listed with the input
  that shows it and the test that is waiting. Fix it in a run of its own:
  `/lilcaddie-bug <what is wrong>`.
- **What no gate checks.** That the phases which may change tests left the
  application alone, that a probe was really made, and that a "defect" is
  the application's fault and not the test's. The skills ask for the proof
  in each document; you read it.
- **A second pair of eyes.** The review skill hands the phase to a subagent
  that saw none of the earlier work, where the harness has them. To make
  it another agent's by rule, add `"apartFrom": ["scenarios", "structure"]`
  to the `review` phase ([More than one agent on a
  run](#more-than-one-agent-on-a-run)).
- **It has not been run by a model, or on a real suite.** It is driven end
  to end in tests, with a script standing in for a test runner.

### Seeing a pull request through

The `pr-sync` flow takes an open pull request that reviewers have commented
on, that conflicts with its base branch, or both, and works through it.
Nothing is pushed and nothing is posted until you approve.

```sh
git switch plus-sign-login          # the pull request's branch, with nothing uncommitted
lilcaddie flow install pr-sync --set test_command="pnpm test"
lilcaddie start pr-sync --goal "Bring pull request 482 up to date and answer its review"   # or /lilcaddie-pr-sync
```

1. **Survey.** The agent reads the pull request and writes down what stands
   between it and a merge: each thing a reviewer asked, numbered `C-1`,
   `C-2`, … with its address; each file that conflicts; each check that
   fails. lilcaddie asks the code host for the open review threads itself, and
   the phase passes only when every one is in the list.
2. **Sync.** It merges the base branch in. For each conflict it reads the
   commits on both sides and resolves the file so that both changes hold,
   then writes down what each side wanted. lilcaddie checks from git that the
   base is merged in and nothing is left unresolved, and runs your tests.
3. **Investigate.** For each comment it reads the code, runs it where the
   comment is about behaviour, and reaches a verdict: `fix`, `answer` (the
   code is right; here is why) or `ask` (yours to decide). No code changes.
4. **Fix.** It makes each fix, with a test where behaviour changes, one
   commit to a comment, and drafts the reply to every comment. lilcaddie runs
   the tests.
5. **Publish.** It shows you how each conflict was resolved, what was done
   for each comment, and each reply word for word, and stops. You approve
   with `lilcaddie approve`. Only then does it push, without force, and
   post the replies you approved. lilcaddie then reads the pull request: its
   checks passed, it no longer conflicts, and every thread from the survey
   holds an answer.

What to know:

- **It needs GitHub's `gh`, signed in.** lilcaddie holds no credential. The
  commands the gates run are options in `.lilcaddie/loops/pr-sync.json`
  (`view`, `threads`, `checks`), so another code host's tool can stand in
  if it prints the same fields.
- **`slop-score` watches the fixes in observe mode**, as in `quick`: it
  reports on the lines added, and blocks nothing.
- **The base is merged in, never rebased.** Nothing is force-pushed:
  reviewers have read the commits that are there.
- **The agent never resolves a thread, and never merges.** The reviewer
  decides whether an answer settles it; merging is yours.
- **Only review threads are counted by a gate.** A request in a review's
  summary or a general comment is listed by the agent, and no gate checks
  that none was missed. A pull request with more than 100 review threads
  goes to you.
- **A reviewer's "changes requested" does not hold the last phase.** It
  stays until they look again, which no agent can make happen.
- **Comments that arrive after the survey are not part of the run.** The
  last gate names them; start another run for them.
- **It has not been run by a model, or on a real pull request.** It is
  driven end to end in tests, in a git repository with a local remote and
  recorded answers standing in for `gh`.

### Security tools

The security phases run these by default. lilcaddie does not install them:

| Tool                                                        | Checks                                                   | Default command                                                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Semgrep](https://github.com/semgrep/semgrep) CE (LGPL-2.1) | Security bugs in the code                                | `semgrep scan --config p/default --error --metrics=off .`                                          |
| [Trivy](https://github.com/aquasecurity/trivy) (Apache-2.0) | Vulnerable dependencies, secrets, insecure configuration | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` |
| [Gitleaks](https://github.com/gitleaks/gitleaks) (MIT)      | Secrets committed to the repository                      | `gitleaks dir .`                                                                                   |

The `security` flow can also run [OSV-Scanner](https://github.com/google/osv-scanner)
and a [ZAP](https://www.zaproxy.org/docs/docker/baseline-scan/) baseline scan
of a running copy of your application; both are off unless you set them.
Change or clear any command when you install the flow:

```sh
lilcaddie flow install feature --force --set sast_command="semgrep scan --config p/python --error --metrics=off ."
lilcaddie flow install feature --force --set secrets_command=""   # do without Gitleaks
```

A scanner that is not installed fails its gate with a message saying so. It
is never taken as "no findings". lilcaddie does not install tools:
`flow install` looks for each command's program on your PATH and names the
ones that are missing, so you find out then and not when a gate first stops
the work.

`init` and `setup` do more in a new project, so that a first run is not
stopped by a scanner you do not have. A scanner that is not on your machine
is left out of the flows they install: its command is set to empty, and it is
not run. They say which scanners were left out, and print the command that
adds one once it is installed, for each flow:

```sh
lilcaddie flow install quick --force --set sast_command="semgrep scan --config p/default --error --metrics=off ." --set test_command="pnpm run test" --set sca_command="" --set secrets_command=""
```

That is the command for a machine with none of the three scanners, in a
project whose test command was read from its manifests. The printed command
names every variable the install set to something other than its default,
so run as printed it changes only the scanner being added. A forced install still puts any variable it is not
given back to its default, which is why the command is printed whole. Another
scanner is added the same way, by leaving its `--set <variable>=""` out. A flow you install yourself with
`flow install` is not treated this way: its scanners stay in, and a missing
one stops the phase that runs it.

To do without all the scanners, by your own choice:

```sh
lilcaddie flow install feature --force --no-scanners
```

The security phase then rests on the written review alone, and its gate says
so each time.

The first run of each scanner is slow and needs the network: Trivy downloads
its vulnerability database (about 140 MB) and Semgrep fetches its rules.
Semgrep exits 1 on any finding, including ones about your repository's
configuration rather than the change in hand; expect to triage on first use.

### Accessibility

`feature`, `bug`, `migration` and `tech-debt` have an **accessibility** phase
after the security review. It applies to work with a user interface (the
run's `has_ui` output); for anything else the agent records that there is
none and every gate of the phase stands down.

The agent checks each screen the change touches against WCAG 2.2 level AA
three ways: with an accessibility testing tool, with the keyboard alone, and
by reading what the screen tells a screen reader. It writes
`accessibility.md` and sets `accessibility_verdict`; `fail` sends the work
back to the build.

The tool is one your project already has. Name its command and lilcaddie runs
it itself at the gate, on work with a user interface, and requires exit 0:

```sh
lilcaddie flow install feature --force \
  --set accessibility_command="npx playwright test a11y"
```

| Tool                                                                                                                          | A command that exits non-zero on a violation       |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| [axe-core](https://github.com/dequelabs/axe-core) in a test runner (`@axe-core/playwright`, `cypress-axe`, `jest-axe`)        | your test command, e.g. `npx playwright test a11y` |
| axe-core's command line (`@axe-core/cli`)                                                                                     | `npx @axe-core/cli http://localhost:3000 --exit`   |
| [Pa11y](https://pa11y.org) (`pa11y-ci`)                                                                                       | `npx pa11y-ci`                                     |
| [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) (`@lhci/cli`), with an assertion on the accessibility category | `npx lhci autorun`                                 |

lilcaddie installs none of them, and a tool that is not installed fails the
gate: it is never taken as "no violations". With no command set, the agent
runs whichever of these the project has, and the gate passes saying that the
check rests on the agent's word. A tool finds only what a program can find,
which is why the keyboard and screen-reader passes are done either way.

### Verification

The **verify** phase of `feature`, `bug`, `migration` and `tech-debt` has
the agent use the work as a person would meet it: each criterion's trigger,
the integration tests and, where there is an interface, screenshots. It writes
`verification.md` and sets `verify_verdict`. The phase passes only on
`pass`; `fail` sends the work back to the build after the third failed
attempt, so a criterion that does not hold never reaches the audit.

The verdict is one word about the whole; the gate `criteria-verified` reads
the rows behind it. Every criterion of the run (`AC-` in `spec.md` or
`bug.md`, `B-` in `scope.md`) needs a row in the table under "Functional
checks" with its id in the first cell, an answer that begins with "pass"
under "Result" (in `migration` and `tech-debt`, "yes" under "Same?"), and
something under "Evidence" that is there: an evidence record of this phase
by its number (`#12`), a screenshot in the run's folder, or a test file by
its path. A criterion with no row, a row that says "fail", and a row that
names nothing that can be found each hold the phase, whatever
`verify_verdict` says, and the refusal names each criterion. The gate checks
that the evidence is there; it cannot check that it shows what the row
claims, and a record of a command counts whatever its exit code.

A project whose flows were installed before this gate has it once they are
installed again (`lilcaddie update`).

When a verdict holds a phase back, the refusal says what failing again will
do, read from the phase's own `onFail`: go back to a named phase, stop for a
person (the audit does this), or end the run.

### Looking at the interface

`/lilcaddie-visual <screen>` has the agent photograph a user interface and hold
each picture to a fixed list of rules, with or without a run. The
verification phase of the four code flows does the same when the work has a
user interface. The method is one skill, `lilcaddie-visual-review`:

- **What is captured:** each state a user meets (with content, empty,
  loading, after an error, after success), at 320 and 1280 CSS pixels wide
  and at 768 for the ordinary state, with the longest content, with keyboard
  focus on a control, with text at 200%, and in each colour theme.
- **What each picture is held to:** 31 numbered rules, each something that
  can be seen or measured: it shows what was asked for, layout, text, colour
  and contrast, controls, forms, states and feedback, movement. They are the
  published ones (WCAG 2.2 AA, Nielsen Norman Group's usability heuristics,
  Apple's Human Interface Guidelines, Material Design 3, Core Web Vitals),
  written as what to look for and the number to measure against; the sources
  are listed in `packages/harness/scripts/flows/visual.cjs`.
- **What comes back:** findings, each with the rule, what was measured and
  how to put it right, marked Critical, Important or Minor. The review
  passes with no Critical and no Important finding. Nothing is fixed: the
  review reports.

The agent takes the pictures with what is there: the project's own
screenshot command, a browser test tool the project has, or a browser tool
the harness offers. It installs nothing, and stops if there is none.

During a run the review is recorded as evidence of kind `visual-review`, and
`lilcaddie view` shows it on the run's page under **What it looked like**: every
screenshot the run recorded, whether lilcaddie opened it at a check or the
agent listed it, and the findings. The review is the agent's own account,
and the page says so.

The run's page also lists **the documents it wrote**: the reports lilcaddie
rendered from the record, and the text files in the run's folder
(`docs/<area>/<slug>/`, the folder the flows write their idea, spec, plan and
the rest into). Picking one opens it on the page, Markdown laid out or as
written. A document is the file as it is in the checkout now, not as it was
when the run wrote it; the page says when it last changed.

Where the run's folder holds a `design.md`, the page shows it near the top as
**System design**, with its Mermaid diagrams drawn. It is the agent's own
account, and the page says so. A diagram Mermaid cannot read is shown as
written.

### What a gate proves

A gate that only counts what the agent says is not proof, so each result
says what its verdict rests on (`basis` in its evidence). Every gate built
into lilcaddie states one of five words:

| Basis       | Stated by                                                                                                                               | The gate saw                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `observed`  | `evidence` with `"observed": true`                                                                                                      | A command lilcaddie ran itself, and the tree it ran on    |
| `exit-code` | `command`, `standards` at `enforce`                                                                                                     | Only how the command exited, not what the command checked |
| `files`     | `file`, `grep`, `artifact`, `instructed`, `unchanged` (from `protect`), `scope` (from `allow`), `standards` at `resolve` and `bindings` | The content of files in the checkout                      |
| `approval`  | `approval`, `standards` at `approved`                                                                                                   | A person's recorded approval                              |
| `reported`  | `evidence` without `"observed": true`, `output`                                                                                         | Nothing: a record or a value the agent wrote              |

A gate that could not judge (it threw, a custom gate is not registered or
answered malformed, or any gate said it did not evaluate) states
`not-judged`, whatever basis it stated. So does a `standards` gate that
passes because the project has not taken up rule packs. A custom gate is given
no basis by lilcaddie: its own code states one, any word it likes, including
one such as `files` that keeps its pass out of the residue below; one that
states none is given as `files`.

Of the gates the flows ship, `output-equals` states `reported` with the name
of the output, and it is the gate that passes every verdict a gate of the
flows passes on: plan, review, security, accessibility, verification and
audit. The spike's `verdict` and the product-idea flow's `recommendation`
are a condition of no gate; you decide on them. `mutation-score` states
`reported`, because the score is a number the agent set.
`accessibility-check` and `visual-check` state `exit-code` when the loop
gives them a command and `reported` when it does not; `visual-check` states
`report` where it read a test report the command wrote. `security-scan`
states `reported` where the loop file sets every tool it names not to run. A gate that passes
because an output the agent set makes it not apply (`onlyIf`, `has_ui` set
to false, or a return visit, `unlessSet`) states `reported` and names the
output and its value; one that passes because a person has not yet approved
states `not-judged`.

The gates that check the written documents, `doc-complete`,
`citations-resolve`, `findings-answered`, `ids-traced`,
`criteria-verifiable` and `criteria-verified`, state no basis. They are
shown as `files`, and so are left out of the residue, though what the
documents say is the agent's word.

The flows' test and visual gates run the command themselves, and state a
basis of their own:

| Basis       | The gate saw                                                       | It cannot be passed by                                        |
| ----------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| `report`    | The command's own test report: which tests passed, failed, skipped | A crash, an empty suite, a deleted, skipped or renamed test   |
| `exit-code` | Only how the command exited                                        | Saying the tests ran. A crash still looks like a failing test |
| `exit-code` | Screenshots a visual command wrote during the gate's own run       | An old picture, a blank capture, a text file named `.png`     |
| `reported`  | Real images in the folder; who took them is the agent's word       | A blank capture, a tiny image, a file that is not an image    |

To get the stronger two, tell the flow where your commands write their
reports. JUnit XML, [CTRF](https://ctrf.io), Jest or Vitest JSON and
Playwright JSON are read, with no package to install:

```sh
lilcaddie flow install feature --force \
  --set test_command="node --test --test-reporter=junit --test-reporter-destination=reports/tests.xml" \
  --set test_report="reports/tests.xml" \
  --set visual_command="npx playwright test" \
  --set visual_report="reports/visual.json"
```

With a test report, the run carries proof from phase to phase:

1. Where the tests are written, they must **fail** — at least one test that
   ran and failed, not a command that crashed. lilcaddie writes the failing
   tests' names to `docs/<area>/<slug>/proof/tests.json`.
2. Every later phase protects that file, so it cannot be edited.
3. Where the tests must **pass**, each recorded test must be in the report as
   passed, under the same name. One that was deleted, skipped or renamed is
   named and fails the gate.

`migration` and `tech-debt` have no failing step. There the record is the
tests that pass before the work begins, and each must still pass after it.

Every result is stored with its evidence: the command, its exit code, the
counts, the report's SHA-256, and for screenshots each image's size and
SHA-256. With a visual command that compares against baseline images, as
Playwright's `toHaveScreenshot` does, a visual difference fails the gate.

What is still the agent's word, and says so: every verdict a gate of the
flows passes on, and the mutation score. Those gates check form, not truth,
state `reported`, and are listed in the residue. The written documents, the
visual review's findings among them, are the agent's word too, but the gates
that check them state no basis: they are shown as `files` and left out of
the residue.

**A report says what each pass stood on.** The reports the flows install
print `basis:` beside every gate, mark a gate that was judged but not
enforced as "not enforced", and list under `## Exceptions` the run's
waivers, break-glasses, repins and changes accepted under a break-glass, or
"None". A record among them that cannot be read is listed as a line saying
so and what to do; the report is still written, and the run still judged,
but it cannot be approved until the record is repaired. `reported` is printed as "reported (the agent's word)", so that it
is not read as `report`, which is a tool's own report file, and `not-judged`
as "not judged". Any other word a gate states is printed as it was stated,
also where its stored evidence was cut for length. A result that states no
basis is printed with its built-in gate's while the loop file is the one the
run started with, and otherwise, or for a custom gate, as `files`.

**So does every place you approve a run.** The run's residue is the same
exceptions, every waiver a judging of the run counts (a waiver of yours with
no run among them), each gate that last passed on any basis but `files`,
`observed` or `approval`, and each gate that was not enforced; at most 200
entries, with the total, or "at least" a number where there were too many to
read. It is listed:

- by `lilcaddie approve`, which prints it and then records the approval in
  the same command, without asking again. To read it before you decide, run
  `lilcaddie residue [<run-id>]`, which prints the same lines and approves
  nothing;
- by the viewer, in its approval dialog, above the approve button;
- by the device approval page, before it offers your passkey. A page that
  was not sent the residue does not offer to approve.

Where it cannot be read, because a stored record is damaged, the run is not
approved anywhere, and nothing is recorded: `lilcaddie approve` prints "The
run's residue could not be read:" with why and what to do, and exits with an
error, as `lilcaddie residue` does; the viewer's dialog lists the same lines and keeps Approve off until
the record is repaired; the device page refuses.
[What lilcaddie's verdicts rest on](THREAT_MODEL.md) lists what a passed run
guarantees and the holes known today.

### Holding work to published standards

The gates above prove the agent's own tests ran. They cannot prove the tests
asked the right questions: an agent that writes the tests and the code holds
itself to its own bar. **Rule packs** hold it to a bar it did not write,
drawn from published standards: OWASP ASVS 5.0.0, NIST SP 800-63B, CWE, and
architecture patterns. Each rule cites its source and has a fixed check,
and lilcaddie runs the check itself. The agent cannot edit, skip or pass a
rule; a person can set one aside, with a reason, on the record.

A project takes them up with one command, from a person's own terminal:

```sh
lilcaddie standards init --profile public --sensitive identity
```

That writes `.lilcaddie/standards/profile.json` and records your approval of
it. The profile counts only as a person approved it: once it is edited, the
gates fail until a person runs `lilcaddie standards approve
.lilcaddie/standards/profile.json`, and once a project has one, removing it
fails them too. It sets the level security
is held to: **ASVS level 2 for every project**, even one behind a VPN, and
level 3 for `regulated` work or a project that holds money, health or
identity data. A lower level counts only once a person signs for it
(`lilcaddie standards lower --level 1 --reason "…"`), and only where the
profile asks for it too: set `"securityLevel"` in
`.lilcaddie/standards/profile.json`, then approve the changed profile. The same
key can raise the level, which needs no sign-off of its own. Architecture goes by
the signals instead (`--services`, `--team-size`, `--frontend`, `--cli`,
`--scale`):
a pattern is called for only where the signals say so, so a small service is
not handed a gateway it does not need. The library has thirty-eight
patterns. Every back end gets configuration from the environment, layering,
injected units, structured logs and graceful shutdown. Two or more
services add health checks, timeouts, retries with backoff and tracing.
A front end gets components, and a state store from medium scale up.
Repositories come from medium scale up. A command-line program (`--cli`)
gets its arguments through a parser with `--help` and `--version`, a
meaningful exit status, diagnostics on stderr and no secrets in its
arguments. The rest come only when a specification tags them
(`pattern:cache-aside`): API gateway, circuit breaker, idempotency keys,
transactional outbox, idempotent consumer, API versions, cache-aside, paged
collections, bulkhead, queue-based load levelling, saga, CQRS, event
sourcing, database per service, backends for frontends, strangler fig and,
at large scale, sharding; and for a command-line program `--json` output,
colour only for terminals, no prompts without one, layered configuration and
a clean Ctrl-C. A tag is a decision to build the pattern, so none of these
is given to a project by its size alone.

Eight flows use the rules phase by phase: every one whose work changes what an
application does or how it is built. Until a project has a profile, their gates pass and
say so.

| Phase of `feature` | What happens                                                                                                                                                                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spec`             | **Gate**, stage `resolve`. Reads the spec's `## Capabilities` tags (`handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or `none`), resolves what the work owes, and records it, hashed, in the ledger |
| `plan`             | The agent reads what it owes with the MCP tool `standards_obligations`, and plans a task for each rule the code does not hold yet                                                                                                              |
| `architecture`     | The agent tags each library pattern the design uses, as `- pattern: saga` in the spec. **Gate**, stage `resolve` again: the patterns' rules join the list, and a pattern the project's signals do not call for is refused                      |
| `plan-audit`       | The agent reports any rule that no task or component delivers, which sends the plan back                                                                                                                                                       |
| `tests`            | The agent writes a failing test for each rule about behaviour that no test covers                                                                                                                                                              |
| `implement`        | The agent builds so that each rule holds                                                                                                                                                                                                       |
| `verify`           | **Gate**, stage `enforce`. Resolves again and runs every obligation's checks. A rule that fails names its control and the standards it answers to. A rule that cannot be judged fails too, saying what it needs                                |

The others work the same way, each with the phases it has:

| Flow        | `## Capabilities` tags in | `resolve` gate at      | `enforce` gate at |
| ----------- | ------------------------- | ---------------------- | ----------------- |
| `feature`   | `spec.md`                 | `spec`, `architecture` | `verify`          |
| `task`      | `spec.md`                 | `spec`                 | `check`           |
| `quick`     | `change.md`               | `plan`                 | `check`           |
| `bug`       | `root-cause.md`           | `root-cause`           | `verify`          |
| `migration` | `scope.md`                | `scope`, `plan`        | `verify`          |
| `tech-debt` | `scope.md`                | `scope`, `plan`        | `verify`          |
| `incident`  | `root-cause.md`           | `root-cause`           | `verify`          |
| `security`  | `scope.md`                | `scope`                | `rescan`          |

A second `resolve` adds the patterns the design or the plan chose. A flow with
one `resolve` has no phase to choose them in, so work whose design turns on a
new pattern belongs in `feature`. Between the gates the agent is told what to do
and nothing checks that it did: the check that counts is the last one.

A small fix can meet a rule the code broke long ago. In `quick`, `bug`,
`migration`, `tech-debt` and `incident` the agent is told to run
`lilcaddie standards check` before it changes any code. If a rule fails that
this work is not meant to fix, it stops and tells the person, who fixes it first
in a run of its own or sets it aside for this run with
`lilcaddie standards not-applicable <control> --reason "…" --run <id>`. In
`security`, a rule that fails becomes a finding.

`perf`, `testing`, `spike`, `teach`, `tune`, `pr-sync`, `product-idea`,
`onboard`, `bind` and `agent-instructions` have no such gates: `perf` replaces
one piece of code with one proven to give the same answers, `testing` changes
only tests, and the rest write documents, plans or notes, or handle a pull
request. A loop of your own is held to the rules once it has both gates.

A flow is copied into the repository when it is installed. One installed by an
earlier version keeps the gates it came with until it is installed again, with
`--force` where files differ, which replaces your edits to them.

Three things keep it honest:

- **A backstop.** The code and templates the run changed are scanned for signs of each
  capability: a `bcrypt` import, a password field, an upload handler. One the
  spec never tagged fails the gate, so nothing gets past by not being
  mentioned. A changed file over 2 MiB, or one that cannot be read, fails it
  too, by name. A person clears a wrong one with
  `lilcaddie standards not-applicable capability:<tag> --reason "…"`.
- **Nothing is dropped silently.** An obligation resolved earlier in a run
  cannot vanish later without `lilcaddie standards drop <control> --run <id>`.
- **The library is pinned.** It is copied into the record by hash the first
  time a run uses it, and the run is judged by that copy to the end: an
  upgrade of lilcaddie mid-run changes nothing.

The checks never know the project's language. A rule is a `grep` over the
code, `cases` sent as JSON lines to a small **adapter** that calls the
project's own function (`lilcaddie standards adapter node` prints one), an
`http` request to the running service, or a `concept`, which the project's
**binding** says how to find. A binding maps each concept ("request
validation", "a reusable unit") to a framework, with a check and good and bad
samples; lilcaddie refuses a check that cannot tell them apart. The `bind`
flow drafts one (`lilcaddie start bind --goal "NestJS"`), and a person
approves it by its hash: a binding changed afterwards counts for nothing
until it is approved again. `lilcaddie standards example nestjs` shows one;
there are examples for Angular, Ionic, React and Vue on the front end; NestJS, Express, FastAPI, Django, Spring Boot, Quarkus, ASP.NET Core, Axum (Rust) and Go's net/http on the back end; and clap (Rust), cobra (Go), picocli (Java), CLI11 (C++), System.CommandLine (.NET), Typer (Python) and commander (Node) for command-line programs. Every pack, pattern
and concept, with which example bindings define each concept, is in
[`standards/library.md`](standards/library.md), generated from the library.
The formats of the profile, a binding, a pack, the checks and the adapter, each
with an example and every key explained, are in the built-in guide, under
[Rules and architecture patterns](https://willcooley.github.io/lilcaddie/docs.html#standards)
(also in `lilcaddie view`, under **Docs**).

Rules of the project's own, such as how refunds are rounded, go in a pack in
`.lilcaddie/standards/packs/`, and count once a person approves it. Such a pack,
or a binding, may also use a `command` check, judged by how the command exits.
Deleting
an approved pack fails the gate until a person takes the approval back with
`lilcaddie standards revoke <id>`. Every
sign-off, and how to end one, is in the command reference. The design and its
limits are in [`design/rule-packs.md`](design/rule-packs.md).

### Checking a site's theme

A site's theme can be written down in one file, `DESIGN.md` at the root of its
repository: its colours, text styles, spacing, corners and components as YAML,
and in ordinary words what they are for. The format is Google's
[design.md](https://github.com/google-labs-code/design.md), so other tools can
read the file too.

```md
---
name: Harbour
colors:
  light:
    primary: '#1a4b8c'
    on-primary: '#ffffff'
    surface: '#ffffff'
    on-surface: '#1c1b1f'
  dark:
    primary: '#a8c7fa'
    on-primary: '#062e6f'
    surface: '#1c1b1f'
    on-surface: '#e6e1e5'
typography:
  body-md:
    fontFamily: Inter, sans-serif
    fontSize: 16px
    lineHeight: 1.5
rounded:
  md: 8px
components:
  button:
    backgroundColor: '{colors.light.primary}'
    textColor: '{colors.light.on-primary}'
    rounded: '{rounded.md}'
---

## Overview

Calm and plain, for people who are at work.
```

```sh
lilcaddie design check              # DESIGN.md at the root of the repository
lilcaddie design check other.md     # another file
```

It changes nothing, and exits with 2 when it finds a problem. It is stricter
than Google's own checker, which lets some broken files through:

| Rule                  | A problem when                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `design/unreadable`   | The YAML cannot be read, there is none, or the file is over 256 KB                                                  |
| `design/twice`        | A name or a section is there twice, or two names would be the same in CSS                                           |
| `design/yaml-feature` | It uses an anchor, an alias, a tag or a merge key, each of which hides what a value is                              |
| `design/reference`    | A reference leads nowhere, back to itself, or to the wrong kind of value                                            |
| `design/value`        | A value is not what its place needs, such as a size with no unit                                                    |
| `design/modes`        | The `light` and `dark` colours do not have the same names                                                           |
| `design/minimum`      | There is no `primary`, `surface` or `on-surface` colour, or no text style                                           |
| `design/contrast`     | Text is too faint on its background: under 4.5 to 1, or 3 to 1 for large text (WCAG 2.2, 1.4.3, AA), in either look |
| `design/see-through`  | Text or its background is translucent, so its contrast cannot be known                                              |

Colours are written as hex, `rgb()`, `hsl()` or `oklch()`. Names such as
`white` are refused, and so is `transparent`: leave the line out instead. A
component that names a `light` colour is checked with the `dark` one of the
same name too. What is worth a look and no reason to fail, such as a colour
nothing uses or a component whose text has no background to be compared with,
is printed after the problems.

#### Building its CSS

Say in `.lilcaddie/config.json` where the CSS goes and in which format, and run
`lilcaddie trust` after the change, as after any to that file:

```json
{"design": {"file": "src/theme.css", "format": "tailwind"}}
```

```sh
lilcaddie design build
```

It writes the file, and only from a theme with no problem. Change `DESIGN.md`
and build again; never edit the file by hand. A file there that lilcaddie did
not write is left alone. The same theme always gives the same text, so leave
the file out of what your formatter rewrites.

| In `DESIGN.md`                           | In the CSS                                                                                                | Tailwind classes, for example              |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `colors.primary`, `colors.light.primary` | `--color-primary`                                                                                         | `bg-primary`, `text-primary`               |
| `typography.body-md`                     | `--text-body-md`, with `--line-height`, `--letter-spacing` and `--font-weight` after it; `--font-body-md` | `text-body-md` and `font-body-md` together |
| `rounded.md`                             | `--radius-md`                                                                                             | `rounded-md`                               |
| `spacing.gutter`                         | `--spacing-gutter`                                                                                        | `p-gutter`, `gap-gutter`                   |
| `motion.enter`                           | `--ease-enter`, `--transition-duration-enter`, `--transition-delay-enter`                                 | `ease-enter`, `duration-enter`             |

Components are checked and not written: which tokens a button uses is for the
button's own code.

- **`css`**, the default, puts the properties on `:root`.
- **`tailwind`** puts them in the theme of Tailwind 4. Import it after
  Tailwind: `@import "tailwindcss"; @import "./theme.css";`.

In both, a theme with two looks is dark where the person's system is, and a
page chooses for itself with `data-theme="light"` or `"dark"` on its `html`
element. Tailwind's own `dark:` classes know nothing of `data-theme`; with
the theme's colours you seldom need them.

Some names mean something in Tailwind already: with a spacing called `full`,
`w-full` would no longer be the whole width. In the `tailwind` format such a
name is a problem, `design/tailwind`, and `design check` says so too. Spacings
called `xs`, `sm`, `md` and so on are fine: `p-sm` is your spacing, and `w-sm`,
`min-w-sm`, `max-w-sm` and `basis-sm` stay the widths Tailwind has. The one
exception is `inline-sm`, with its `min-` and `max-`, which becomes your
spacing.

Nothing yet holds a page to the theme. What is planned is in
[`design/site-design.md`](design/site-design.md).

### Your own flows

Installed files are yours: edit any loop, skill or command, and installing
again will not overwrite your edits (`--force` does). To start a new flow:

```sh
lilcaddie flow new release
```

writes a three-phase loop, a skill and a command to edit.

Or have an agent write it with you: `/lilcaddie-create` in your harness. It asks
what the stages of the work are and what must be true to leave each one,
proposes the phases and their gates as a table, and writes the loop, its
skills and its start command only after you agree. It uses the commands your
repository really has, and it never starts a run.

To share a flow with a team, put a folder with a `flow.json` anywhere and install it by path:

```sh
lilcaddie flow install ../team-flows/release
```

```json
{
  "name": "release",
  "description": "How we ship.",
  "include": ["../shared"],
  "variables": {
    "test_command": {"description": "Runs the tests.", "default": "npm test"}
  }
}
```

Beside `flow.json` go `loops/`, `gates/`, `skills/`, `commands/` and
`artifacts/`, installed into `.lilcaddie/` as they are. `__TEST_COMMAND__` in
any file becomes the value of `test_command`. `include` installs another
folder's files too; lilcaddie's own flows include a shared folder of gates.

## Writing loops

A loop is one JSON file in `.lilcaddie/loops/`. It is data, never code, and it
is checked strictly: an unknown key is an error, so a typo such as `gate` for
`gates` is reported instead of producing a phase with no exit checks.

`.lilcaddie/loops/bugfix.json`:

```json
{
  "name": "bugfix",
  "description": "Reproduce a bug, fix it, prove it.",
  "phases": [
    {
      "id": "reproduce",
      "instructions": "Write a failing test that reproduces the bug. Record the failing run as evidence.",
      "gates": [
        {"type": "command", "run": "npm test", "expectExit": 1},
        {"type": "evidence", "kind": "reproduction"}
      ]
    },
    {
      "id": "fix",
      "instructions": "Fix the bug without changing the test.",
      "protect": ["test/**"],
      "gates": [{"type": "command", "run": "npm test"}],
      "onFail": {"retry": 3, "then": "escalate"},
      "outputs": {
        "summary": {
          "type": "string",
          "description": "One sentence: what was wrong."
        }
      }
    }
  ]
}
```

Check it, then start it:

```sh
lilcaddie validate
lilcaddie start bugfix --goal "Login fails for emails with a plus sign"
```

### Meaning files

A gate's command is held fixed as text, and what that text does is decided
elsewhere: `npm test` runs whatever `package.json` says. A loop can name
such files at its top level, beside `name` and `phases`:

```json
{
  "name": "bugfix",
  "meaning": ["package.json", "vitest.config.*"],
  "phases": [
    {
      "id": "fix",
      "gates": [{"type": "command", "run": "npm test"}]
    }
  ]
}
```

When a run starts, lilcaddie records the hash of every file the patterns
match, and for a pattern that is a plain path with no file there, that it is
absent. From then on a file that changed, appeared or went is
[drift](#a-run-is-held-to-the-rules-it-started-under): the run stops with
`E_DRIFT`, naming the file, exactly as it does for a changed gate. So is a
meaning file that can no longer be read, or patterns that now match more
than 500 files: the run's status is still answered, but its gates are not
judged until the files can be read as they were, or a person aborts the
run. `lilcaddie repin` cannot accept that.

**That is the cost.** Adding a dependency in the middle of a run changes
`package.json`, and the run stops until the file is put back or a person
accepts the change with `lilcaddie repin`. An agent cannot. Name only the
files that decide what the gates mean; no flow lilcaddie ships names any.

- At most 50 patterns, each a path or a glob inside the repository: an
  absolute path, or one with a `..` part in any of its `{a,b}` expansions,
  is refused when the loop is loaded. So is a glob longer than 1,000
  characters or standing for more than 64 patterns, and one with a part that
  names a file in more than one way: `.` or an empty part, a name ending in a
  dot or a space, or a short name such as `NAME~1`. A leading `./` is accepted.
- A run is not started where the patterns match more than 500 files, where
  a meaning file cannot be read, or where a plain path names a folder; a
  repin is refused where one has become a folder.
- Files are compared byte for byte, so a change of line endings alone is
  drift. A symbolic link is hashed as the link, by where it points: a
  change to the file it points at is not drift.
- A glob does not reach into the folders lilcaddie does not walk:
  `node_modules`, `.git`, `.hg`, `.svn`, `.turbo`, `.lilcaddie/state`, and
  another checkout kept inside this one. A glob under one of the first five,
  or under `.lilcaddie`, is refused when the loop is loaded, since it would
  match nothing there. A plain path is read where it is, so name a file
  there by its path, except under `.lilcaddie/state`, which changes with
  every call and is refused by path or by a glob that can reach it. A glob
  is read only from the folder its pattern starts with, up to its first
  wildcard; where that folder cannot be read, the run is refused, or shows
  drift if it is under way.
- The list is part of the loop file, so it is covered by
  [`lilcaddie trust`](#agreeing-to-what-a-repository-would-run). The files it
  names are not: neither `trust` nor `lilcaddie ci` looks at them.

### A phase

| Field          | Meaning                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| `id`           | Required. Lower-case name, unique in the loop                                                                 |
| `title`        | Shown in the status. Defaults to the id                                                                       |
| `instructions` | What the agent is told to do                                                                                  |
| `skill`        | Name of a skill the agent should use for this phase                                                           |
| `gates`        | Exit checks. All must pass                                                                                    |
| `outputs`      | Values the agent must record. Each required one becomes a gate                                                |
| `protect`      | Globs that must be unchanged when the phase ends                                                              |
| `allow`        | The only globs that may change during the phase; needs a git repository                                       |
| `by`           | The agent the phase is for: a name, or one part of one (`reviewer`)                                           |
| `apartFrom`    | Phases this one must be done apart from: not by the agent that passed them                                    |
| `artifacts`    | Artifacts to render before the gates are judged                                                               |
| `onFail`       | `{"retry": n, "then": "escalate" \| "abort" \| {"goto": "<phase id>"}}`; a `goto` to a later phase is refused |

### Gates

| Type         | Example                                                                                       | Passes when                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `command`    | `{"type": "command", "run": "npm test"}`                                                      | It exits 0 (or `expectExit`) in time                                                                            |
| `file`       | `{"type": "file", "path": "docs/adr/*.md"}`                                                   | A file matches (`"absent": true` inverts)                                                                       |
| `grep`       | `{"type": "grep", "path": "src/**", "pattern": "TODO", "absent": true}`                       | The pattern is found, or is not                                                                                 |
| `evidence`   | `{"type": "evidence", "kind": "test-run", "min": 2}`                                          | That many records exist in this phase                                                                           |
| `evidence`   | `{"type": "evidence", "kind": "test-run", "observed": true, "commands": ["npm test"]}`        | lilcaddie itself saw that run pass, since the last edit                                                         |
| `approval`   | `{"type": "approval"}`                                                                        | A human ran `lilcaddie approve`                                                                                 |
| `artifact`   | `{"type": "artifact", "name": "report"}`                                                      | It is rendered and unedited                                                                                     |
| `output`     | added for you, one per required output                                                        | The output is set and valid                                                                                     |
| `unchanged`  | added for you by `protect`                                                                    | The paths match their hashes at phase entry                                                                     |
| `scope`      | added for you by `allow`                                                                      | Nothing outside the paths changed in the phase                                                                  |
| `instructed` | `{"type": "instructed"}`                                                                      | The review names the instructions lilcaddie issued in this visit, unedited and for the work as it is            |
| `standards`  | `{"type": "standards", "stage": "resolve", "spec": "docs/features/{{outputs.slug}}/spec.md"}` | What that stage asks for holds; see [Holding work to published standards](#holding-work-to-published-standards) |
| `custom`     | `{"type": "custom", "name": "my-gate"}`                                                       | See [Extending](#extending-lilcaddie)                                                                           |

A `command` gate also takes `timeoutMs`, `cwd` and `tailLines`; `evidence`
takes `"scope": "run"` to count the whole run, and an observed one takes
`writes`, [the files its command writes](#evidence-lilcaddie-saw-itself).
`standards` takes a `stage`: `resolve`, `enforce`, `bindings` or `approved`; the
first two need `spec`. With `"requireSetup": false` it passes, and says so, in a
project with no `.lilcaddie/standards/profile.json`; the default is `true`. Any gate takes a `message` to
replace the text shown to the agent when it fails.

**A `grep` gate says only what it read.** A file larger than 2 MB is not
read. Where the pattern must be found, the other files are still judged and
the result names the files left out. Where it must be `absent`, the gate is
not judged while any file was left out, which hands the run to a person:
narrow the gate's `path` so that it leaves those files out. A pattern is
checked together with its `flags` when the loop is loaded, so one that is
valid alone and invalid with `u` is refused there.

**A quick check speaks after an edit.** A `grep` gate with `"absent": true`
may also carry `"quick": true`. After an agent's file tool changes files, the
post-tool hook runs that gate on the changed files alone and adds what it
found to the tool call's reply, in the words the gate uses when it fails.
Nothing is refused, no attempt is used and no gate evaluation is counted; the
finding is kept in the run's activity as `gate:quick-check`. A quick check
that passes proves nothing: the gate is still judged in full, with the
phase's others, when the session stops and when the agent advances. One round
reads at most 50 changed files, gives a check 5 seconds, and adds at most
4,000 characters. The clock is read between files and after the last: one
file's read is not cut short, and a check that ran past its 5 seconds is
reported as not finished. A round of checks that could not run at all says
nothing to the agent and is kept in the activity as a failed
`gate:quick-check`. Files a shell command changed are not seen. No other kind
of gate may be marked: a loop that marks one is refused when it is loaded.
The tests call the hook as a harness does; it has not been tried in a real
harness session.

**A finding can be waived, on the record.** A gate that reports its findings
one by one (a `grep` gate with `"absent": true`, and the `detector` gate under [Custom gates](#custom-gates)) is judged without the
findings a waiver covers, and passes when none is left. Its result says how
many were set aside and by which waivers. A waiver names a gate, what it
covers, a reason of 20 to 500 characters, and who recorded it. An agent may
record only the two narrowest kinds, with the `waiver_record` tool: one
finding (the rule, the file and the text of the line, so that it still
matches when the line moves) or one file, of a gate of its run's current
phase, at most 20 a run, and only of a `grep` gate. Such a waiver counts in that run at once and in no
other, and the run goes no further while one waits: when the phase's gates
next pass it is handed to a person, who runs `lilcaddie waiver confirm <id>`
or `lilcaddie waiver refuse <id>` and then `lilcaddie approve`. A refused
waiver covers nothing, so the gate fails again on the finding. A person records any kind with
`lilcaddie waive <gate> --scope <finding|file|path|everywhere> --reason <why>`,
in force in every run at once, and takes one back with
`lilcaddie waiver revoke <id>`. `lilcaddie waivers` lists them, and marks one
in force that covered nothing the last time its gate was judged, so that it
can be revoked. When several waivers cover a finding the narrowest counts.
Past 2,000 findings a gate sets nothing aside, because not every finding was
seen; a gate of your own says the same of its list by returning
`findingsCut: true`. A quick check after an edit leaves a waived finding out as well. What
this does not cover: the scanner gate, which reads its tools' exit
codes and so has no finding to match; `lilcaddie ci`, which judges without
waivers and still reports a waived finding; and a bundle, which carries a run's waiver events but not the
waivers themselves, and checks the signature of a waiver's settling but not
of its recording. A waiver names its gate by id alone: loops whose gates
share an id share its waivers. It has not been tried in a real harness session.

**A gate fails closed.** A command that times out or crashes, a gate that
throws: all are failures. Nothing unevaluated ever counts as passed.

**A gate has three outcomes, not two.** It passed, it failed, or it could not
be judged at all: a scanner is not installed, there is no git repository to
compare against. The third still fails. What differs is what happens next:
doing the work again cannot install a scanner, so no retry is spent and the
run goes straight to a person.

**A command that never started is not a result.** A `command` gate that
expects a failing exit (`"expectExit": 1`: the test fails first, the scanner
finds nothing) is not met by a program that is missing or a runner that did
not answer, though neither exits 0. It could not be judged. `lilcaddie observe`
records nothing for such a command.

**What may not change is checked before a phase's commands run, and again
after.** `protect`, `allow` and the project's invariants are judged first, so
a command cannot change a protected file, pass, and put it back: a check that
is only met afterwards is not met. For the same reason `lilcaddie observe`
runs nothing while a protected file stands changed.

**What lilcaddie renders is the loop's to say.** An artifact is rendered for a
run only if its loop lists it, its template is held as the run found it
(changing one stops the run, like a changed gate), and a rendered file is
left out of "has the tree changed?" only while it is still exactly what was
rendered.

### More than one agent on a run

Two fields of a phase say whose it is, so that work built on one
subscription is reviewed on another because the loop says so:

```json
{
  "id": "review",
  "by": "reviewer",
  "apartFrom": ["build"],
  "gates": [{"type": "evidence", "kind": "review"}]
}
```

A session is given its name by the person who starts it
(`LILCADDIE_AGENT=codex:reviewer`), and without one goes by its harness
(`claude`, `codex`). `by` fits a whole name or one `:`-separated part of
it, so `reviewer` fits `codex:reviewer` and `claude:reviewer`.
`apartFrom` names earlier phases: whichever agent passed one of them is
refused this one.

An agent the phase is not for is refused its advance, its evidence, its
outputs and its observed commands there (`E_NOT_YOURS`). Nothing is
recorded and no attempt is spent; its status says the phase is not its
own and leaves the instructions out, and its stop hook lets it go.

A session keeps the name it was started with: the pre-tool hook refuses a
shell command that sets or clears `LILCADDIE_AGENT`, or one of the
variables that mark an agent's process (`CLAUDECODE`, `AI_AGENT` and the
like), or that starts a program with the environment cleared (`env -i`).
Two sessions of one name share its reservations, messages, roles and
claims, so when a session starts while another of its name was heard from
in the last half hour, it is told so, and to ask you for names of their
own.

What it is worth: it keeps cooperating agents to their parts. A session is
who it was started as, so this does not stop a process that sets out to
pass for another, and it is not proof of who did the work. A person at a
terminal is never held by it. The driver (`lilcaddie run`) goes by it: a
round goes to the first harness you named that may do the phase.

### Evidence lilcaddie saw itself

Evidence recorded with `evidence add` is the agent's word: "the tests pass" is
a sentence it wrote. A gate with `"observed": true` does not count it. It
counts only a command lilcaddie ran itself:

```sh
lilcaddie observe --kind test-run -- npm test
```

```json
{
  "type": "evidence",
  "kind": "test-run",
  "observed": true,
  "commands": ["npm test"]
}
```

lilcaddie runs the command, and records the exit code it saw and a fingerprint
of the working tree taken after the command ran, once nothing else moved. The
gate then
counts a run only if:

- **it exited as expected** (0, or the gate's `expectExit`: a test-first
  phase asks for 1); and
- **nothing has been edited since.** A run made before the last change proves
  nothing about the code as it is now, so it is stale and does not count.
  This needs a git repository. `"fresh": false` drops the requirement.

**The work must stand still while the command runs.** lilcaddie reads the
state of the working tree before the command and again after it. Where a
file changed in between, nothing is recorded and the call is refused with
`E_CONCURRENT`, naming up to ten of the files: the result would stand for
files the command did not run on. Stop editing, wait for any other session
writing there, and observe the command again. Artifacts lilcaddie rendered
for this run that are still as it wrote them are left out of the comparison,
and so are the files the gate's `writes` names (globs, such as
`"writes": ["docs/features/*/screenshots/*.png"]`): a command whose job is
to write a report or screenshots can then be observed, and the fingerprint
it is recorded with includes what it wrote, so changing those files later
makes the record stale. `writes` is in the loop file, which a person owns;
an agent cannot widen it. Its patterns follow the rules of
[meaning files](#meaning-files), and may name nothing under lilcaddie's own
state folder. Nothing else is left out, not even another run's
reports: a command that itself writes another file git does not ignore,
such as a coverage report, is refused the same way every time, so add that
file to `.gitignore` or to the gate's `writes`. A file staged, or whose mode changed, while the command ran
is refused too, named by what git holds of it. A commit made or checked out
while the command ran is named as `HEAD`. The comparison is git's: a file
git ignores is not seen, and outside a git repository none is made. What git
holds of a file lilcaddie wrote for this run is left out, so a command that only stages
one, or changes its mode, is not noticed; a change to its content is.

A run that proves little is flagged: its output says no tests ran, or the
command selects part of a suite (`-k`, `--filter`, `path::case`). It still
counts, with the caveat shown, because a hint is not grounds to block.
`"rejectWeak": true` refuses it.

An agent does the same through the `evidence_observe` tool. A `command` gate
is the alternative where lilcaddie should run the command at the gate, every
time; observed evidence is for a run that is expensive, or that a phase needs
to have happened at a particular point.

**The gate says which commands, and lilcaddie runs no others.** `commands` is
required with `"observed": true`. `lilcaddie observe` and the
`evidence_observe` tool run a command only when a gate of the current phase
names it, with that gate's `kind`, and they run it in the directory the gate
names (`"cwd"`, the repository root when absent). So what lilcaddie runs for an
agent is always a line a person wrote into the loop file: the agent asks for
the run and cannot choose what is run, or where. Anything else is refused,
with the commands the phase does ask for.

Only a run of exactly `npm test` counts: not `true`, and not
`npm test || true`. With the hooks installed, an agent that starts
`npm test` in its own shell during that phase is refused, once, and told the
line to run instead, so the run is not made twice. Nothing is ever recorded
from the agent's own shell: lilcaddie does not see how a command there exited,
and anyone can write a hook payload that says it passed.

### How a review was made

A review is evidence an agent reports, and the weakest kind is a review by
the session that wrote the work. A record can say which kind it is:

```sh
lilcaddie evidence add review "Read the diff against the spec; approve" --method separate
```

- **`separate`**: a session that did not write the work made it.
- **`author`**: the session that wrote the work made it. The record carries
  a caveat, which the gate that counts it states, the answer to recording it
  states, and the run's report states.

The method is what the recorder says. lilcaddie does not observe which
session wrote a review: it keeps the word in the ledger with the record,
where it cannot be changed afterwards, and it marks `author`. An agent does
the same with the `method` field of the `evidence_add` tool. Evidence of
any kind may state a method.

A gate can ask for it:

```json
{"type": "evidence", "kind": "review", "needsMethod": true}
```

- `"needsMethod": true` counts only the records that state a method. A
  record that does not is left out, and the gate says how many were.
- `"rejectWeak": true` leaves out every record that carries a caveat, so
  with both set only a `separate` review passes the phase.
- Without either, the gate counts records as it always has, and states the
  caveat of any it counted.

The code review phase of the shipped `feature`, `task`, `bug`, `migration`,
`security` and `tech-debt` flows sets `needsMethod`. It accepts an
`author` review and its report says, under the verdicts, that the review was
the weaker kind. A loop installed before this keeps the gate it has until its
flow is installed again.

A review that states its method is answered with **what the checks of the run
let through**: each waiver that set a finding aside, with its gate, scope and
reason, and each caveat on the run's evidence. At most 50 are listed, with
the total. The list comes in the answer, so the verdict is on the record
before the reviewer is shown what the checks did not confirm. If the list
changes a finding, the review is corrected and recorded again; a second review
recorded in the same visit to the phase is marked as made after the list was
shown, and the report says which each was.

### Citations that point at something

A review, an investigation or a list of security findings is read by people who
do not have the code open beside it. The gate `citations-resolve` holds each to
the places it cites: where the document says `src/orders/export.ts:40` in code
marks, that file must be in the repository and have a line 40. It refuses an
invented file and a line past the end of one. It does not check that the line
says what is claimed of it: that stays the reader's judgement.

It accepts a path shortened to its last folders, and a file git knows was
deleted. It leaves alone a path outside the repository, a bare file name that
nothing matches, an address that begins with a host name
(`registry.local/app.web:2`), and anything inside a code block. For code that
has been removed from a file that is still there, cite the path with no line.
Where git fails or takes longer than a minute the gate is not judged, and
names the paths it was looking for. A
repository that installed a flow earlier has the gate once the flow is
installed again.

### Findings that outlive a review

When a code review sends the work back, its document is rewritten by the next
review, and a finding can vanish in the rewrite without anyone deciding it was
fixed. So lilcaddie keeps the findings. At every judging of a review phase the
gate `findings-answered` reads the table under "Findings" and puts each row's
id, severity and the first 300 characters of its problem, with the verdict,
into the ledger with the judging. What is kept is what the review said when
the visit ended, whatever the document says later.

On the next visit to the phase the review is held to them. The status
(`lilcaddie status`, `loop_status`) lists the earlier findings, and so do the
instructions the reviewer of a `feature` or `task` run is given. The review answers each one
under a heading of its own:

```markdown
## Earlier findings

- R-1 closed — every field is quoted now (`src/orders/export.ts:40`).
- R-2 open — the name is unchanged; it stays Minor.
```

A line is an answer when it starts with the id, says `closed` or `open` as
its next word, and goes on to say why. The gate does not pass while a finding
has no answer, and it names the ones that have none. It does not pass an
approving verdict while a finding first kept as Critical or Important is
answered `open`: a finding keeps the severity it was first given, so writing
it down as Minor later changes nothing. A third review answers the findings
of the first two again, since the work has changed again. A new finding takes
an id no earlier finding had.

The gate also refuses what would leave nothing to hold a later review to: two
findings with one id, a severity that is not Critical, Important or Minor,
more than 200 findings, and a review that sends the work back with no finding
written as a row of the table. A review that is refused for one of these is
still kept by the rows that could be read, so the next review has them to
answer.

The run's report lists each finding of a review that sent the work back with
how it ended: `closed`, `open`, or not answered. It says so in one line when
no review sent the work back.

**What this does not do.** `closed` is the reviewer's word. lilcaddie makes
sure every finding is answered and that the answer is on the record; it does
not check that the problem is gone. The findings of a security review, a plan
audit and a final audit are not kept this way, and nothing is carried from
one run to the next.

The review phase of the shipped `feature`, `task`, `bug`, `migration`, `security`
and `tech-debt` flows has the gate. A loop installed before this keeps the
gates it has until its flow is installed again (`lilcaddie update`), and a
run already started is held to the loop it started with.

### Trying a gate before trusting it

A new gate that blocks correct work costs more than it saves: the agent is
sent to fix what is right, and people stop believing the gate. So a gate can
be tried first:

```json
{"type": "custom", "name": "license-check", "mode": "observe"}
```

In observe mode the gate is evaluated and recorded exactly as it would be,
and never blocks. The agent is shown what it found under "Observed only".
Read what it has been saying with `lilcaddie ledger query --kind gates.*`, and
remove `mode` when it is right. Decide beforehand when that will be: a gate
left in observe mode for good checks nothing.

### Invariants: rules no loop can relax

`protect` belongs to a phase, and a loop file can leave it out. An invariant
belongs to the project. Set in `.lilcaddie/config.json`, it holds in every
phase of every loop:

```json
{"invariants": {"protect": [".env", "pnpm-lock.yaml", "infra/prod/**"]}}
```

The files are compared with how they stood when the run **started**, so a
change is not hidden by moving to another phase. A change fails the
`invariant` gate, which no loop defines and none can remove. Where hooks are
installed, the edit is refused before it is made.

When a run really must change one, a person says so, from their own terminal:

```sh
lilcaddie break-glass --reason "This run rotates the staging secret." --path .env --minutes 30
```

That overrides the invariant for **one run**, for the paths named (all of
them if none is), until it **expires** (an hour unless you say; a day at
most). What is changed while it is in force is accepted, and each acceptance
is recorded with the reason and the new hash of each file. After it expires
the accepted change still stands, and a further change does not. It refuses
to run inside an agent process, and needs a reason.

### A run is held to the rules it started under

A run records the hash of its loop, and also of everything else that judges
it: the policy and invariants in `config.json`, the enrolled approvers, every
file under `.lilcaddie/gates/` if its loop uses a custom gate, the templates of
the artifacts it renders, and each
[meaning file](#meaning-files) its loop names. Each gate evaluation
records them again. If any of them changes while the run is in progress, the
run stops:

```
What judges run r_... changed while it was in progress: a custom gate under .lilcaddie/gates/.
```

Otherwise the shortest way past a failing gate would be to edit the gate.
Put the file back and the run continues. If the change is meant — the gate
had a bug — a person accepts it for that run with `lilcaddie repin`, which is
recorded. A changed loop file cannot be accepted this way: abort the run and
start another.

### Outputs

```json
"outputs": {
  "kind":  {"enum": ["bug", "feature"]},
  "files": {"type": "number"},
  "tag":   {"pattern": "^v\\d+$"},
  "notes": {"required": false}
}
```

Types are `string` (the default), `number` and `boolean`. Values are never
converted: `"3"` is refused for a number.

### What happens when gates fail

By default a phase may fail its gates 3 times and be retried; the fourth
failure escalates the run to a human. A run also stops after 30 gate
evaluations, counted from its start or from the last time a person approved
it, so approving a run that ran out gives it 30 more. An advance refused because the files changed while the gates ran is counted as an evaluation as well, though none of its results is recorded, so a gate whose command keeps writing a file git does not ignore ends with a person and not in a loop. Change the defaults for a project in `.lilcaddie/config.json`:

```json
{
  "policy": {
    "retry": 3,
    "then": "escalate",
    "maxIterations": 30,
    "minConfidence": 0.5,
    "oneWayRequiresApproval": true,
    "decisionsRequireApproval": false,
    "stallAfter": 0,
    "maxTokens": 0
  },
  "work": {"maxClaimed": 8},
  "checkout": {"oneWriter": false},
  "guard": {"mode": "enforce"},
  "memory": {"decisionRuns": 3},
  "worktree": {"setup": [], "copy": [], "minutes": 15}
}
```

A phase overrides `retry` and `then` with `onFail`; a loop overrides the
total with `"budget": {"maxIterations": 50}`.

How reversible a decision is, and how sure the agent is of it, are the
agent's own words: `minConfidence` and `oneWayRequiresApproval` hold only an
agent that reports itself fairly. `"decisionsRequireApproval": true` holds
every decision for you whatever it says, and `lilcaddie approve` names the
decisions of a run that took effect without you. A phase may set
`"decisionsRequireApproval"` itself, and its value then stands in place of
the policy's for decisions recorded in that phase: `true` on a `design`
phase holds what is decided there and nowhere else.

`stallAfter` is a breaker, off at 0. Set to 3, a phase whose gates fail three
times running in exactly the same way — the same gates, the same messages —
escalates at once, whatever retries remain: trying again is only worth it
while something changes. A human's approval starts the count afresh.

`maxTokens` is a token budget, off at 0. Set, a phase whose gates fail once
the run has used that many tokens escalates and is not tried again; a run
whose gates pass is never stopped by it, and your approval starts the count
afresh. The count is what the hooks read from the harness's transcript
(Claude Code only today), which an agent on your machine can write: it stops
a run that is spending without getting anywhere, and proves nothing about
what was spent. Setting or changing it is a change to what judges a live
run, like any other policy key.

`work.maxClaimed` is how many pieces of queued work may be claimed at once:
8 unless you say, 64 at most.

`checkout.oneWriter` holds a checkout to one session at a time, and is off
unless you set it. Two sessions in one checkout share its files and
overwrite each other. With it on, the first session to write a file holds
the checkout, and the pre-tool hook refuses a second session's writes,
telling it who holds the checkout and to do its work in one of its own
(`lilcaddie work start`). A holder keeps the checkout while it goes on
working, whatever its tools: 30 minutes in which it does nothing ends its
claim. `lilcaddie checkout` says who holds it, and `lilcaddie checkout
release`, which is yours and not an agent's, ends a claim at once. While
another session holds the checkout, the hook also refuses a git command that
throws working-tree changes away (`reset --hard`, `checkout --`, `restore`,
`clean -f`, `stash`, `switch --discard-changes`). The refusal says how many
files the command would have taken and names the first five, or says that this
was not measured: when git does not answer in two seconds, when the line moves
to another folder first, or for an option the guard does not read.

What it does not do: it sees only the file-writing tools a hook is called
for, so a file written by any other shell command is not refused; a session
is who its harness says it is, and one its harness does not name is neither
held back nor counted; and it holds nothing where the hooks are not
installed.

`worktree` says how to make a new checkout ready to work in, for the
checkouts lilcaddie makes itself: `lilcaddie work start`,
`lilcaddie start --worktree` and an agent's `loop_start` with `worktree`.
`setup` is up to 10 commands, each at most 1,000 characters, run one at a
time in the new checkout, in order, stopping at the first that fails;
`minutes` (1 to 60, 15 unless you say) is the limit for them all together.
`copy` names up to 20 files, as paths inside the repository, copied from
this checkout to the same path in the new one before the commands run.
Only a file git ignores is copied, and not a folder, a link or a file over
1 MiB; one that is missing, refused or cannot be copied is named and the
rest go on. Nothing is prepared while `LILCADDIE_DB` or `LILCADDIE_ROOT` is
set, since the new checkout keeps a record of its own:

```json
{
  "worktree": {
    "setup": ["pnpm install --frozen-lockfile", "pnpm build"],
    "copy": [".env.local"]
  }
}
```

The commands are part of what `lilcaddie trust` shows you, and a change to
them is a change to the definitions: nothing in the section runs until you
agree to it again. The new checkout keeps a record of the preparation in
its own `.lilcaddie/`: each command, its exit code and how long it took,
and the paths copied, never a command's output or a file's contents. When
a command fails or runs out of time, the checkout and its branch are kept
for you to look into, the last 20 lines of the command's output are
printed for you only, no run is started in it, and `lilcaddie status`
there (and an agent's `loop_status`) says the checkout is not ready and to
stop and tell you, until a run is started there. Starting that run is yours:
an agent's is refused while the checkout is not ready. Preparing it again is
yours to do by hand. An agent's `loop_start` waits for the preparation; a
harness that gives up on a tool sooner than the limit stops waiting first,
and the checkout is still prepared and recorded. To take this back out
after an upgrade is undone, remove the `worktree` section: an older
lilcaddie refuses a section it does not know.

`guard.mode` says what the pre-tool hook does when it would refuse a call:
a write to a file the phase or the invariants protect, to a file another
agent reserved, to a checkout another session holds, or a command a gate
wants observed. It is `"enforce"` unless you set it: the call is refused.
With `"guard": {"mode": "monitor"}` the call goes through instead, the agent
is told it would have been refused and why, and a **would-be refusal** is
kept in the record. Use it to see what lilcaddie would stop in a repository
before it stops anything. `lilcaddie guard` lists what was kept, and
`lilcaddie doctor` and `lilcaddie brief` say so for as long as the mode is
on, since nothing is held while it is. Set it back, or take the setting out,
and the next call is refused again.

Monitor mode changes the guard on an agent's actions and nothing else: a
phase still does not pass until its gates do. A gate has an observe mode of
its own (above). In either mode the hook refuses a write to
`.lilcaddie/config.json` itself, so that an agent cannot change the mode, and to
`.lilcaddie/sandbox.json`, which says [where the record is kept](#the-sandbox),
also [while a link keeps the project from loading](#hooks-optional).
Both files are yours to change, and `lilcaddie trust` asks about `config.json`
again when you do. Such a write is not refused while a definition is broken in
another way, such as a loop file that is not valid JSON, nor where
[no hook runs in the sandbox](#hooks-optional).

What it does not do: a refusal that is enforced is still not
recorded; a write made by a shell command is not seen, one to either of those
two files included; and only Claude Code has been seen to show a hook's advice to its
model, so in Codex, Gemini CLI and OpenCode the would-be refusal is kept but
the agent may not be told. And where `checkout.oneWriter` holds a session
back, monitor mode keeps one would-be refusal for every write that session
makes: the list can grow quickly.

`memory.decisionRuns` says for how many later runs a run's decisions are
shown. Each `lilcaddie decide` becomes a memory in its loop's scope, and
without a limit a status fills with earlier runs' answers to their own
questions. A decision is shown to the run that made it, and to the next
three runs of that loop that start after it; from the fourth it is left out
of a status and of a prompt's briefing, and the status says how many were
left out. Nothing is deleted: `memory_recall` and `lilcaddie memory recall`
still find it, and `lilcaddie memory list` still lists it. Set a whole
number from 0 to 50 (0 shows a decision only to its own run), or `"always"`
to show decisions as before. Only decisions that came from a run fade; a
fact, a lesson, a warning or a decision written by hand does not. To keep
what a decision settled for good, write it as a fact with
`lilcaddie memory add`. The count reads the newest 200 runs of every loop
together, so where one loop runs far more often than another, a decision of
the rarer loop can be shown for longer than its number says. Three rests on
one trial of four runs; how often an old decision helps a later run has not
been measured.

**Notes that no longer match the code.** A note outlives the code it was
written about. `lilcaddie doctor` reads every note a session would be shown
(each memory that is neither replaced nor retired, the approved notes about
the application among them) and lists the ones that name something that is
gone:

- a path from the repository's root, such as `packages/core/src/store.ts`,
  or the one file a `path:` scope names, that is not on disk;
- a file name without a folder, such as `engine.ts`, that no file in the
  code map has;
- a name written as code between backticks that the code map does not
  define: `writeMemory`, `refresh()`, or the last part of
  `Engine.advance` when the map holds other members of `Engine`. (It
  holds a class's methods, and not the fields of an interface or the
  properties of an object, so `Finding.verdict` is never reported.)

Each line gives the note's key or the start of its text, its id, and what
it names. Correct a note by writing it again under its key
(`lilcaddie memory add <text> --key <key>`); retire one that no longer
holds with `lilcaddie memory retire <id> --reason <text>`, which a person
runs. Nothing is changed by the check, and it is never a failure: doctor
ends as it would without it.

What it does not do. It asks only whether the place exists, never whether
what the note says of it is still true. A function named without backticks
is not seen, so "none names a file or a symbol that is gone" says the notes
were checked, not that they are right. A plain word between backticks
(`main`, `replaces`), a name in capitals (`E_NOT_FOUND`), a path with a
wildcard, a path the ignore rules leave out, a web address, and a product
written like a file (`Node.js`) are left alone. A symbol is reported when
the map defines it nowhere, which is also true of a name that was never
this repository's; the line says "the code map does not define it" for
that reason. Symbols and bare file names are asked of the code map, so
doctor says when there is no map, or when files have changed since it was
built (`lilcaddie index` brings it up to date; doctor does not, because
that writes to the record).

**Reserving files** is the finer tool, for agents meant to work side by
side in one checkout. An agent says which files it is about to change
(`files_reserve`, or `lilcaddie files reserve "src/billing/**"`), and until
the reservation runs out or is released, the pre-tool hook refuses another
agent's write to them, saying who holds them and until when. It lasts an
hour unless the holder says, a day at most. It is held under the agent's
name (`LILCADDIE_AGENT`, else its harness), so two sessions under one name
are one holder. A reservation that overlaps another agent's is refused,
however the two globs are written (`src/billing/invoice.ts` inside
`src/billing/**`). An agent ends only its own; `lilcaddie files release
--of <agent>` is how you end another's. A shell command is not refused for
the files it writes, but while another agent has files reserved, a git
command that throws working-tree changes away is refused unless it names
only files nobody reserved, and after any other shell command the agent is
told which of the reserved files changed while it ran (and the activity
record keeps a `guard:shell-touched-reserved` entry). A harness with no
hooks is held by nothing. It is kept in one checkout's record, so it does
not reach another worktree.
It was tried with hook payloads in tests, not with two live sessions.

### Secrets and the record

The ledger is not meant to be edited afterwards, so what goes into it is checked first. What a
person types to their agent, the arguments of every recorded tool call and
command, what a gate's command and an observed command printed, decisions,
memories, goals and evidence all pass through one filter before
they are written, and what looks like a secret is replaced by a marker such
as `[redacted:github-token]`:

| Taken out                                              | Recognised by                                   |
| ------------------------------------------------------ | ----------------------------------------------- |
| Tokens of GitHub, AWS, Slack, Google, Stripe, `sk-…`   | Their prefix and length                         |
| Private keys, JSON Web Tokens, `Bearer` and `Basic`    | Their armour or layout                          |
| The password in a URL                                  | `scheme://user:…@host`                          |
| A value given to `password`, `token`, `apiKey` and kin | The name, and a value with a letter and a digit |
| Your own keys                                          | The exact values of the environment variables   |
|                                                        | whose names say they are secrets (`*_API_KEY`…) |

It goes by shape, never by how random something looks: a file's hash in a
gate's evidence is as random as a key, and must stay. So a secret of no
recognisable shape that is not in your environment is kept. Treat this as
what lowers the risk, not as proof the record holds no secret; one that
does get in can only be dealt with by changing it.

An output is the exception: it is refused, not cleaned, since a gate reads it
and a run is routed on it. The refusal names the kind of secret, never the
secret, and nothing is recorded. An output of more than 4,000 characters is
refused too.

To keep no prompt text at all, in `.lilcaddie/config.json`:

```json
{"record": {"prompts": false}}
```

Each prompt is then recorded by its length alone. The file is one of those
`lilcaddie trust` covers, so a change that switches recording off is asked about.

An **escalated** run waits for you. Look at `lilcaddie status`, then
`lilcaddie approve` to let it continue or `lilcaddie abort` to end it. `approve`
refuses to run inside an agent process.

## Runs beside each other

A checkout holds one run at a time. To have a second run go beside it,
start it in a checkout of its own (in the sandbox, a run on a copy is
given a record of its own with `--own-record`; see
[Approving with a device](#approving-with-a-device)):

```sh
lilcaddie start bug --goal "Login fails for emails with a plus sign" --worktree plus-sign
```

That makes a git worktree in a folder beside the repository
(`<repository>.plus-sign`), on a new branch `run/plus-sign` from the commit
you are on, gives it the definitions this repository has (also where git
ignores `.lilcaddie/`, as a new worktree then has none), and starts the run
there. Where `.lilcaddie/config.json` says how to prepare a checkout
(`worktree`, under [What happens when gates fail](#what-happens-when-gates-fail)), it prepares this
one first, and starts the run only when that worked. It prints the folder,
the branch, each preparation command with its seconds, and the run's id.
Work on that run in that folder; the one here goes on untouched. If the
run cannot be started, the folder and the branch are taken away again; if
the preparation fails, they are kept for you, with no run in them, and the
command exits 2.

From the command line only a person makes one: it puts a folder and a
branch beside your repository. An agent can ask for one through the MCP
server, when you tell it to do the work apart: `loop_start` takes a
`worktree` name, makes the same folder and branch, and from then until
that run ends the session's lilcaddie tools answer from the new folder's
record, and are logged there, except `agent_send`, whose messages stay in
the checkout the session was opened in. The session's hooks do not follow:
they still watch the folder the session was opened in, so **nothing guards what the agent writes in the
new folder**. A session opened in that folder is guarded there. A session
started later answers from its own folder again. This is not offered
inside the sandbox, and it has not been tried with a real harness.

The definitions must be ones you have agreed to run
(`lilcaddie trust`); the new checkout is then not asked again. Work you
have not committed is not carried into it.

The viewer's first page lists every run going now, in every checkout of
this repository and of each application on your list: what it is for, how
far it has got, where it is, and whether it waits on you. A run that
waits on you comes first and names the folder to act in, because
`lilcaddie approve` approves the run in the folder it is typed in. The
list keeps itself current while the page is open: a change in a checkout
it already shows appears within a few seconds, a new checkout within
about ten. It shows at most 50 runs and says how many more there are.
For changes, at most 50 checkouts that have a record are watched. A change in
any other shows once you reload the page, or once something changes in one that
is watched.

## The queue: more than one piece of work

A run is one piece of work in one checkout. When there is more to do than
that, file it:

```sh
lilcaddie work add "Add a paid_at column to orders" --loop migration
lilcaddie work add "Show paid_at on the invoice page" --loop feature --after w_mf3k2a1b9c
lilcaddie work list --ready
```

`--after` holds a piece back until another is done, so `work list --ready`
is always what can be started now. Take a piece and do it in a checkout of
its own, so other work goes on beside it:

```sh
lilcaddie work start w_mf3k2a1b9c
```

That claims the piece and makes a git worktree for it in a new folder beside
the repository, on a new branch `work/w_mf3k2a1b9c`, gives it this
repository's definitions (so the worktree keeps a record of its own, also
where git ignores `.lilcaddie/`), prepares it where `.lilcaddie/config.json`
says how (`worktree`, under [What happens when gates fail](#what-happens-when-gates-fail)), and says
what to run there. A preparation that fails leaves the worktree, its branch
and your claim in place for you to look into, and the command exits 2. Where
git tracks `.lilcaddie/`, the definitions copied in are the ones in this
checkout, with any change you have not committed. It is yours to run, not an agent's: a checkout on your machine is
your decision. An agent takes work with `work claim` and makes the worktree
with git itself.

When the run there has completed, carry its record back:

```sh
lilcaddie bundle export r_mf3k9x2a1b    # in the worktree
lilcaddie work done w_mf3k2a1b9c --bundle ../myrepo.w_mf3k2a1b9c/.lilcaddie/bundles/r_mf3k9x2a1b.json
```

| Command                                        | Does                                                                                                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `work add <goal>`                              | Files work. From an agent it is a proposal                                                                                                                                   |
| `work list [--ready] [--all]`                  | The queue, oldest first. A piece taken in from a GitHub issue names it                                                                                                       |
| `work accept <id>`                             | **Human only.** Accepts a proposal                                                                                                                                           |
| `work start <id>`                              | **Human only.** Claims it and makes its git worktree                                                                                                                         |
| `work claim <id> [--by] [--minutes]`           | Takes ready work for four hours unless you say; at most a day. Claim again to keep it                                                                                        |
| `work release <id>`                            | Gives it back                                                                                                                                                                |
| `work done <id> [--run <run-id>]`              | Marks it done: on a completed run of this record, or by a person                                                                                                             |
| `work drop <id>`                               | **Human only.** It will not be done                                                                                                                                          |
| `checkout`                                     | Says which session holds this checkout, where `checkout.oneWriter` is set                                                                                                    |
| `checkout release [--note]`                    | **Human only.** Ends a session's claim on the checkout                                                                                                                       |
| `guard [--hours <n>]`                          | Says whether the guard on an agent's actions refuses or only records (`guard.mode`), and lists what it would have refused in monitor mode: 24 hours unless told, 672 at most |
| `files`                                        | Lists the files agents have reserved in this checkout                                                                                                                        |
| `files reserve <glob>... [--minutes] [--note]` | Reserves files: another agent's write to them is refused                                                                                                                     |
| `files release [<glob>...] [--of <agent>]`     | Ends reservations: an agent its own, a person anyone's                                                                                                                       |

What the queue is careful about:

- **An agent proposes; a person accepts.** A goal is what the session that
  takes the work is told to do. If an agent could file work that another
  agent then picked up, one session would be writing the next one's
  instructions. So work filed by an agent is `proposed`, and nothing can
  claim it until you run `work accept`. Read the goal first.
- **A claim is a lease, not a lock.** Two takers cannot both get one piece,
  and a session that dies does not hold work for ever: when its claim runs
  out the work is open again. At most eight pieces are claimed at once.
- **Done rests on something.** An agent marks work done by naming a run of
  this record that completed, so the run's gates stand behind it. It must
  hold the claim on the work, the run must have started after it claimed
  it, and one run marks one piece of work done; an agent cannot release or
  close a claim another agent holds. A run in another worktree is in that
  worktree's record, which this one cannot read: there, you say it is
  done.
- **A worktree does not ask for `lilcaddie trust` again** while its loops and
  gates are exactly the ones you agreed to, and your trusted repository's
  own git lists it as a worktree. Change a definition there and it asks. A
  copy or a clone is never taken on its own word.

### Where a piece came from

Every piece of work records where it came from: it is `local`, filed on
this machine with `work add` or proposed by an agent, or it names one
GitHub issue, as `owner/name#number`. A piece that names an issue is a
linked piece. It is where a board a team shares begins
([`design/team-board.md`](design/team-board.md)): the repository's issues
as the list of work, and each machine's queue holding a copy of the pieces
it has taken in.

A linked piece says which issue it names wherever the queue is shown:

```text
[w_mf3k2a1b9c] proposed; waits for a person to accept it · from acme/app#12 — Fix the login form
```

The agent's `work_list` tool says the same, the dashboard's Work page
shows a `from acme/app#12` badge on the piece, and `work list --json` gives
every piece a `source` (`local` or `github`) and an `external`, which is
the issue's name, or null for a local piece. The name is shown as text; it
is not a link. A local piece is shown exactly as before.

- **One issue has one piece.** A second piece naming an issue that a piece
  already names is refused, and the refusal says which piece has it.
- **A linked piece is a proposal.** It waits for `work accept` like work an
  agent filed, because an issue's text can be written by anyone who can
  open an issue.
- **Nothing makes a linked piece yet.** `work add` and the agent's
  `work_propose` take no issue name, and no other command or tool does.
  `lilcaddie work sync`, which will take a repository's labelled issues
  in, is the next step and is **not built**. Nothing here reads GitHub or
  starts `gh`.

### A run's record, carried: bundles

A store belongs to one checkout. A bundle is one run's record as a file:
every ledger event of the run, each with its hash and the hash before it.
Tool calls and prompts are left out.

| Command                          | Does                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `bundle export <run-id>`         | Writes the run's record to `.lilcaddie/bundles/<run-id>.json`, or `--out`, sealed            |
| `bundle verify <file>`           | Checks it, says what that proved, and changes nothing. Exit `2` if it does not hold          |
| `bundle import <file>`           | Records here, as one event, that a bundle that holds was shown                               |
| `work done <id> --bundle <file>` | Closes work on it: the bundle must hold and its run must have completed                      |
| `bundle origin`                  | Prints this checkout's id and public key: what `bundle export` seals with                    |
| `bundle enroll <name> -- <key>`  | **Human only.** Enrolls another checkout's key in `.lilcaddie/origins.json`, under that name |

What a bundle is worth, said plainly:

- **Each event is as it was hashed.** Change a gate's result in the file and
  `verify` names the event. The run's loop, the hash of that loop, its goal
  and its start time must be those of its first event, and the ledger head
  the bundle names must not contradict its last event. Of the status the
  bundle gives its run, one thing is checked: it says `completed` exactly
  when the events hold the run being completed. Its end time is not checked.
- **It is not proof the run happened.** Whoever writes the file can write
  all of it. Hashes show the events agree with each other, no more.
- **A signature is what nobody else can make.** A person's approval signed
  with a key enrolled in **this** project's `approvers.json` is checked;
  what the bundle says about itself is not believed.

#### What a verified bundle proves

`bundle verify` says one of two things about a bundle that holds, as
`proved` in its `--json` output and in words otherwise. A bundle that does
not hold proved nothing: `proved` is `null` there, and only its problems
are printed.

- **`consistency`**: its events agree with each other. Anyone can write
  events that agree, an agent included, so this does not show that a person
  approved anything. It is all that can be said where this project enrolls no
  approver, or where no person acted in the run.
- **`approvals`**: the events agree, the run holds at least one action of a
  person, and a key enrolled in this project's `approvers.json` signed every
  one of them.

A project with no approver enrolled still verifies an unsigned bundle, as
`consistency`. To refuse one, ask for more:

```sh
lilcaddie bundle verify run.json --require-signed   # fails on an action of a person no enrolled key signed
lilcaddie bundle verify run.json --require-origin   # fails unless a checkout this project knows sealed it
```

**An event cannot be left out before a person's action.** When a person
acts on a run (an approval, an answer to a decision, a break-glass, a
re-pin, a waiver a person recorded, or one confirmed, refused or revoked),
the event records
`runHistory`: a digest of every event of the
run before it. It is inside what the signature covers. `verify` works it out
again from the events in the bundle, so removing or changing an earlier
event shows, signed or not: unsigned it is a check of consistency like the
hashes, and whoever rewrites the events can rewrite it too. Two limits: an
event after the run's last action of a person is not covered by it, and a
record made by a lilcaddie from before this carries no `runHistory` and
verifies as it did, with nothing said about what might be missing.

**Events after a person's last action are covered only by a seal.** Nothing
a person signed or recorded reaches past their last action: someone holding
the file can add a `run.completed` after the last approval, hashed as the
ledger hashes it, and the bundle still verifies, as `approvals` where the
approval was signed. Only a seal covers those events, and only where it is
asked for: without `--require-origin` a seal can be taken off the file and
nothing is said. Taking work in from another checkout does not ask for one
today: `work done <id> --bundle <file>`, `bundle import` and the bundle a
driven run hands back are all checked with no requirement, so a bundle
changed in that way is taken as held, signed and completed. Where that
matters, check the file yourself first, with `--require-signed` and
`--require-origin`.

A waiver an agent recorded is not a person's action and asks for no
signature; the person's confirming or refusing of it is one. A recorded
waiver counts as an agent's only where its event says so: one that does
not say who recorded it is held to be a person's, and asked for a
signature.

**A seal says which checkout wrote the file.** Each checkout has a key of
its own, made the first time it is needed and kept beside its store, outside
git. `bundle export` signs the whole bundle with it, and the bundle carries
the checkout's id, its public key and the signature as `origin`. `verify`
then says one of three things:

- not sealed: nothing says where the file came from;
- sealed by a checkout this project does not know: the file is as that
  checkout wrote it, events after the last action of a person included, but
  anyone can make a key, so this says nothing about whose checkout it is;
- sealed by a checkout this project knows by name.

A seal that does not match the bundle always fails: the file was changed
after it was sealed. To know a checkout, print its key there with
`lilcaddie bundle origin` and enroll it here, as a person:

```sh
lilcaddie bundle enroll laptop -- "<the key, whole>"
```

That writes `.lilcaddie/origins.json`. Commit it, and agree to it with
`lilcaddie trust`: it is one of the files that need your agreement. A list
that cannot be read stops only the verification that needs it: of a sealed
bundle, or with `--require-origin`. A seal
is the checkout's word, not a person's: anything running in that checkout
can export a sealed bundle. It shows where a record came from and that it
arrived whole, and it does not show that a person approved what is in it.
A lilcaddie from before seals refuses a sealed bundle, because it reads no
field it does not know: update the one that reads.

So an agent may close work on a bundle only when it carries a signature by
an enrolled person. Without one a bundle is its maker's own account, and
closing work on it is yours to do.

### A run's record, carried with its commits

A bundle in a file has to be handed over. A record in the repository's own
history travels with a push. Three commands, each one's use a person's to
decide; nothing is written to a commit or to the history until you ask.

**Claiming.** Have each commit made while a run is live name that run:

```sh
lilcaddie claim on       # human only; once per repository
```

This writes git's own `prepare-commit-msg` step into the repository's git
folder. From then on a commit made while a run is live carries one more
line in its message, `LilCaddie-Run: <run-id>`; a commit made with no live
run is left as written, and so is one that already carries the line. The
step never stops a commit: whatever goes wrong, the commit goes ahead with
its message as you wrote it. A `prepare-commit-msg` step the repository
already had is kept beside it and still runs first; `lilcaddie claim off`
takes lilcaddie's out and puts yours back.

- The step runs this lilcaddie by its full path; `--command` names another
  way to run it.
- Where the repository keeps its hooks in a tracked folder (as with Husky),
  `claim on` writes nothing and prints the one line to add to your own hook
  instead: a step there would carry one machine's path into the branch.
- Git worktrees share one hooks folder, so `claim on` in one turns claiming
  on in all of them. Each commit still names the run of the checkout it is
  made in.
- It is the first thing lilcaddie writes inside `.git`. It is a few lines of
  shell; read it at `.git/hooks/prepare-commit-msg`.

**Attaching.** When a run is completed, keep its record in the history:

```sh
lilcaddie bundle attach r_mf3k9x2a1b     # human only
git push origin 'refs/lilcaddie/runs/*:refs/lilcaddie/runs/*'
```

`attach` records which commits were made since the run started (one event,
`run.attached`, at most 500 commits), exports the bundle, and stores it as
a git object under `refs/lilcaddie/runs/<run-id>`. It adds no file to any
branch, moves no branch and pushes nothing: it prints the push command, and
you run it. Attach from the branch the run's commits are on, since "the
commits made since the run started" are those of the branch checked out.
Attaching again replaces what was kept. A run that is not completed is
refused, and so is an attach from inside the sandbox.

**Checking.** Anyone with the history can then ask about a range:

```sh
git fetch origin 'refs/lilcaddie/runs/*:refs/lilcaddie/runs/*'
lilcaddie bundle check origin/main..HEAD
```

| Outcome    | Means                                                                                                                                                                           | Fails the check      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `verified` | The run's record is there, every event is as it was hashed, the run completed, a person's actions are signed by a key this repository enrolls, and the record names this commit | no                   |
| `missing`  | No record is attached for the run the commit claims                                                                                                                             | yes                  |
| `invalid`  | The record does not hold, is of another run or of a run that is not completed, is over 32 megabytes, or carries a person's action no enrolled key signed; the reason is printed | yes                  |
| `unnamed`  | The record holds and does not name this commit, as after a rebase or a squash                                                                                                   | only with `--strict` |

A commit that claims no run is counted and never fails: claiming is not
required of every commit. The exit code is `0`, or `2` when something
fails. `--json` prints one document of kind `bundle-check`. A range of more
than 1,000 commits is refused. The check changes nothing, in git or in
lilcaddie's record, and an agent may run it.

What it shows, and what it does not:

- **A claim is the commit's own word.** Anyone can type the line. What makes
  it more is the record naming that commit, and the record holding.
- **A record is its maker's account** unless a person's signed approval is
  in it, exactly as with a bundle in a file. A run with no approval gate has
  nothing signed, and is `verified` on its hashes alone.
- **Tried on one machine only.** The commands are tested with real git
  repositories and real commits on Windows. No record has been pushed to or
  fetched from a real remote, no code host's squash or rebase has been
  seen to keep or drop the line, and nothing here has run in a CI job.

### A run kept as a case

`lilcaddie case freeze <run-id>` writes a completed run to
`.lilcaddie/cases/<run-id>.json`: its goal, the hash of the loop that judged
it, the commit it began at where one was recorded, and how many times each
gate failed before it passed. It is what a later change to a loop or a
skill can be measured against.

`lilcaddie case replay <run-id> -- <command>` does that work again. It is
yours to run, not an agent's. It starts a run of the same loop with the
same goal, starts your command (whatever starts your agent, such as
`claude -p "Read lilcaddie status and do what it says."`), and after each
round of it judges the run's gates itself, so the result does not rest on
the agent saying it is done. Then it prints each gate's failures the first
time and this time. The replay's record is a temporary one that is deleted:
inside your command, `lilcaddie status` and `lilcaddie advance` act on the
replay, and this project's record gains no run.

```sh
git worktree add ../replay <the commit the case began at>
cd ../replay
lilcaddie case replay r_… --rounds 3 -- claude -p "Read lilcaddie status and do what it says."
```

It refuses a checkout that is not at the case's commit with nothing
uncommitted, unless you pass `--any-tree`: the command changes the checkout
it works in, so replay in one made for it. `--rounds` (1 unless you say, 20
at most) is how many times the command is started while the run is still
going; `--timeout-ms` bounds one round, an hour at most. Exit `2` if the
replay did not complete. One replay is one sample: an agent does not do the
same work the same way twice. The `tune` flow does this several times
over, on copies, for a change it is asked to measure: see
[Tuning what an agent is told](#tuning-what-an-agent-is-told).

## Routing between loops

Without an orchestrator, you start each loop by name. With
`.lilcaddie/orchestrator.json`, lilcaddie chooses the next loop from what has been
recorded:

```json
{
  "routes": [
    {
      "id": "done",
      "when": {"run": "bugfix", "status": "completed"},
      "to": "$done"
    },
    {
      "id": "bug",
      "when": {"output": "triage.kind", "equals": "bug"},
      "to": "bugfix"
    },
    {
      "id": "feature",
      "when": {"output": "triage.kind", "equals": "feature"},
      "to": "feature"
    },
    {"id": "first", "to": "triage"}
  ]
}
```

Routes are tried in order and the first whose `when` holds wins. A route goes
to a loop, to `$done` or to `$halt`. Conditions may read:

| Condition                                          | True when                      |
| -------------------------------------------------- | ------------------------------ |
| `{"output": "triage.kind", "equals": "bug"}`       | That loop recorded that output |
| `{"run": "bugfix", "status": "completed"}`         | Such a run happened            |
| `{"last": "bugfix", "status": "failed"}`           | The most recent run is that    |
| `{"artifact": "report"}`                           | It is rendered and unedited    |
| `{"file": "docs/adr/*.md"}`                        | A file matches                 |
| `{"gate": {"type": "command", "run": "npm test"}}` | That gate passes               |
| `{"all": [...]}`, `{"any": [...]}`, `{"not": ...}` | Combinators                    |

```sh
lilcaddie route --dry-run   # which route would match, and why; changes nothing and runs no command
lilcaddie route             # take it
```

Routing happens only between runs. If the same route would be taken twice
with nothing changed in between, the orchestrator halts instead of looping.
After `$done` or a halt, `lilcaddie reset` begins a new piece of work.

## Artifacts

An artifact is a file rendered from the record of a run. Two files define one:

`.lilcaddie/artifacts/report.json`:

```json
{"output": "docs/runs/{{run.id}}.md", "template": "report.md"}
```

`.lilcaddie/artifacts/report.md`:

```
# {{loop.name}} — {{run.id}}

**Goal:** {{run.goal}}

{{#each phases}}- [{{state}}] {{title}}
{{/each}}
## Evidence

{{#each evidence}}- {{kind}}: {{summary}}
{{else}}None recorded.
{{/each}}
```

Name it in a phase to have it rendered, and gate on it to require it:

```json
{
  "id": "report",
  "artifacts": ["report"],
  "gates": [{"type": "artifact", "name": "report"}]
}
```

A template can read `run`, `loop`, `phases` (each with its `gates`),
`decisions`, `evidence`, `outputs` and `ledger` (the `seq` and `head` hash of
the ledger when it was rendered; see [Checking the record](#checking-the-record)). The language has values, a few filters
(`json`, `len`, `upper`, `lower`, `trim`, `mark`, `passfail`) and `each`, `if`
and `unless` blocks. It has no clock and no I/O, which is what makes a render
reproducible.

```sh
lilcaddie artifact verify   # every artifact is unedited and reproducible
```

Never edit a rendered artifact. Record what is missing and render again.

## Checking the record

Everything above rests on the record being what happened. Two commands check
it.

```sh
lilcaddie ledger verify
```

```
✓ 212 events; the chain is intact.
  head: 9f2c…e41a
```

Each event carries the hash of the one before, so an edited event breaks
every hash after it. That shows the events agree with each other. It cannot show they are the events you had last week: someone who can write the file
can rebuild the whole chain, and it will verify. What settles that is a head
hash kept **somewhere the store's writers cannot reach** — a commit message,
a ticket, a report in git. `lilcaddie approve`, `break-glass` and `repin` print
the head when a person acts, and a template can put `{{ledger.head}}` in a
report. Later:

```sh
lilcaddie ledger verify --expect-head 9f2c…e41a   # at least the first 12 characters
```

exits 2 unless that hash is still in an intact chain, and 1 if what you gave
is not at least 12 characters of a hash.

```sh
lilcaddie conformance
```

runs eleven numbered checks and exits 2 if any fails:

| Check | Claim                                                                                         |
| ----- | --------------------------------------------------------------------------------------------- |
| `C01` | The ledger is intact                                                                          |
| `C02` | No run advanced or completed while an enforced gate was failing                               |
| `C03` | Every completed run was completed by a recorded decision                                      |
| `C04` | Approvals, rejections, break-glass, re-pins and rule-pack sign-offs were not made by an agent |
| `C05` | Every record in a table has its ledger event, and the reverse                                 |
| `C06` | Every rendered artifact is unedited and reproduces from its recorded data                     |
| `C07` | Every live run is still judged by the loop, policy and gates it started with                  |
| `C08` | Every accepted change to an invariant file was made under a break-glass                       |
| `C09` | Every human-only action since an approver was enrolled is validly signed                      |
| `C10` | Every piece of work has the source its ledger event gave it                                   |
| `C11` | Every stored row holds what its ledger events state                                           |

`C04` reads who recorded each action. It catches an agent that got past the
"human only" refusal; it does not authenticate the person.

`C05` asks whether a row has its event; `C11` asks whether the row still
says what the event said. It works out from the events alone what each row
of seven tables should hold (evidence, outputs, approvals, waivers, gate
results, break-glasses and rule-pack sign-offs) and names up to five rows that differ, each with
its table, its id and the columns that differ, and how many differ in all.
A gate result's `attempt`, `message` and `evidence` are in no event, so
they are reported as not comparable and an edit to one is not caught. `C11`
also names a row its events state that is not stored, as "(no stored row)"
with the event's number, so a deleted waiver or gate result is caught there,
though `C05` does not look at waivers or require a row for every judging of
a gate.

**A store that is not lilcaddie's own is refused when it is opened.** The store
is a file, and a file can arrive inside a cloned repository or be edited by
anything that runs as you. lilcaddie opens it with SQLite's `trusted_schema`
off, and refuses one that lacks the triggers that keep the ledger from being
edited, or that holds a trigger or a view lilcaddie did not make (such a
trigger would run inside lilcaddie's own writes). A new store is created
readable by you alone, where the file system has such a thing. A store git
tracks may have come with the repository, so its approvals of rule packs are
not counted: a standards gate fails and says so. Where the store lies behind a
link, git is asked about the place the link leads to as well. Where git cannot
answer for a project that is in a repository, the approvals are not counted
either.

### Agreeing to what a repository would run

A loop file names shell commands, and a custom gate is code. They arrive with
a clone, and an agent that can write the repository can write them. So
lilcaddie runs none of it until you have said, once, that this repository's
definitions are yours to run:

```sh
lilcaddie trust   # lists what lilcaddie would run, then records that you agree
```

Read the list. It is the same decision as running a script someone sent you. It
names each command of a loop, with the folder it runs in where that is not the
project's own (``runs `npm test` in packages/shop/``), each custom gate with all the options it is given,
each command that `orchestrator.json` runs to choose a loop, and each case in
`gate-tests/` with its options, since a gate may take a command from them. No
line is cut, and a character you could not see is taken out or shown as its code,
such as `[U+202E]`.
Until you have agreed, `advance`, `check`, `observe`, `route`,
`artifact render`, `standards check`, the agent's tools and the stop hook refuse, saying so, and
run nothing; what only reads (`status`, the ledger, the code map, a dry-run
route) works as always.

`lilcaddie map check` and an agent's `map_check` wait for the same agreement,
because they run the project's own lint and typecheck commands
([the architecture map](#the-architecture-map)). They wait for it also where
nothing is defined under `.lilcaddie/`. `trust` lists those commands with the
rest. They are run as they are written at the time: a change to one of them
is not asked about again.

**An agreement you gave before lilcaddie had the rule check covers the loops
and gates only.** They go on running as before. `lilcaddie map check` and
`map_check` are refused until you run `lilcaddie trust` once more, which
agrees to both.

A git worktree of a repository you agreed to is not asked about again: for its
definitions where they are the same as the ones you agreed to, and for the
lint and typecheck commands as they are written in that worktree. The
repository you agreed to has to list the worktree as its own.

What you agreed to is a hash of the files that decide what is run or told
to an agent: `.lilcaddie/loops/`, `gates/`, `artifacts/`, `skills/`,
`commands/`, `gate-tests/`, `orchestrator.json`, `config.json`,
`approvers.json`, `origins.json` and `clubhouse.json`. The last decides what is
sent to [a Clubhouse server](#sending-records-to-a-clubhouse-server), and where.
How the lines of a text end makes no difference to it. A file
that is not UTF-8 is compared to the byte, so there other line ends count as a
change: save such a file as UTF-8 if git writes its line ends anew. Skills
and commands are among them because `lilcaddie sync` copies them into each
harness, where they become what every session is told: until you have
agreed, `sync` refuses to write them out, and `setup` and `update` leave
that step out and say so; `trust` then does it, for the harnesses
`agents.toml` names. If one of these files cannot be read, `trust` refuses and
no agreement is kept: make the file readable or delete it, then agree again.

`trust` also refuses, and names the folder, where a folder inside `skills/`,
`commands/` or `gate-tests/` is one it does not look into:

- a folder that holds a `.git`, such as another checkout;
- `node_modules`, `.turbo`, `.hg`, `.svn` or `.git` itself.

Files in there could be used without your having been asked about them. Put an
ordinary folder with the files themselves in its place, or take it away. If such
a folder appears after you agreed, the agreement no longer holds.

The same goes for a link: while any of the files and folders above is a
symbolic link, or holds one, nothing is agreed to and nothing is run, because
what a link leads to can change without your being asked. These refuse it by name, as
in `.lilcaddie/loops is a link; put the folder itself there.`:

- **Whatever loads the project, `status` too**, where the folder `loops/`, `gates/` or
  `artifacts/` is a link, or one of the five `.json` files, or a file for a loop, a
  gate, an artifact or an artifact's template. What such a folder or `.json` file leads
  to is not read. A folder inside `artifacts/` that a template is in is refused by name
  as well where it is a link, wherever it leads. With the hooks installed, an agent's file writes
  and some of its shell commands [are then refused too](#hooks-optional).
- **`lilcaddie sync`**, where `skills/` or `commands/` is a link or holds one at any depth.
  Nothing is compared or written, and `sync --check` refuses it too.
- **`lilcaddie key enroll` and `lilcaddie device confirm`**, where `approvers.json` is a
  link. Nothing is read or written through it.

`.lilcaddie` itself may be a link. A change to what is behind it is noticed like any
other, and asked about again.

The list names the commands of the rule-pack files in `.lilcaddie/standards/`
too. Those files are not in the hash: each counts only once a person approves
it, by its own hash.

A command that `agents.toml` declares is not written through a link either:
`commands install`, `setup` and `update` refuse where `.lilcaddie/commands`, or the
file they would write in it, is one. And no skill or command is written out through a
harness's folder that leads out of the repository or into `.git`. Both hold whether or
not what the link leads to is there yet. **The files of a flow are not held to this**:
`flow install`, `setup` and `update` write them also where a folder of `.lilcaddie/` is a
link, to where it leads.

What you agreed to is kept in your own lilcaddie directory
(`~/.lilcaddie/trusted.json`), by repository, and never in the repository. **A
change to any of those files is asked about again**: after you edit a loop,
install a flow, or pull someone else's change to one, run `lilcaddie trust`
once more. That is also the measure against an agent writing itself an easier loop between runs: the loop it wrote is not run until you have read it.

**lilcaddie runs what it read, not what is there later.** It reads each of
these files once, works out the hash from what it read, and makes the loops and
gates from the same text. Before it uses them it checks that you agreed to that
hash, and that the files are still the same. So a definition that was changed,
read and put back is not run. The same text is what `lilcaddie sync` writes out
for each harness, and what `lilcaddie gate test` takes its cases from: a skill, a command
or a case that changes after your agreement was checked is used as you agreed to
it.

`trust` is human-only, like `approve`: it needs a terminal, or the button of
a viewer you started at one. For a repository
that keeps its record in the sandbox, it is asked on your machine before a
command is sent there, because your machine is where a gate's command runs.

**Your machine also looks just before it runs each command the sandbox asks
for.** It runs nothing, and says why, where:

- nobody has agreed yet, or a definition was changed, added or deleted since;
- the definitions lilcaddie loaded in the sandbox are not the ones you agreed
  to. It sends their hash with each command of a loop or a rule pack, so a
  definition that was changed, loaded and put back is refused too;
- the sandbox's image holds an older lilcaddie, which does not send that hash.
  Run `lilcaddie sandbox build` again;
- the command is a loop's, and the repository no longer defines a loop: one that
  was started and then deleted runs none of its commands;
- the command is a check of a rule pack, run by `lilcaddie standards check`,
  and the repository defines nothing under `.lilcaddie/` to agree to;
- the command is one of `map check`'s, and your agreement covers the loops and
  gates only.

A refused command is an error, and the judging ends there: `advance`, `check`,
`observe` and the agent's tools say why, no result or evidence is recorded, and
the run stays where it was. One thing may have been done by then: `advance` and
`check` write the phase's documents before its gates run. Where a command is
refused after that, those documents stay, and the record says they were written.
Agree, then ask again. Questions to `git` are not
held back.

**What an agreement does not hold back:**

- **What the agreed code runs or reads for itself.** A command runs your
  project's scripts as they are at the time. So does a gate that runs a command,
  or opens or starts a file by its path, and it reads the `tree` beside a case of
  `gate test` as it is then. None of those files is part of what you
  agreed to, and a file a command names can change just before it runs.
- **Code a gate sets out to load.** A plain import of a file you did not agree to
  is refused. A gate can get round that, for example with `createRequire` and a
  path outside `gates/`. Nothing stops it, so agreeing to a gate is trusting all
  that it does.
- **A command that no definition names.** Your machine does not compare the
  command it is asked to run with the definitions, and the hash that comes with
  it is the sandbox's own word. A program in the sandbox that holds the address
  lilcaddie sends commands to could send another command with the right hash.
- **A program running as you.** It can write the file your agreements are kept in.

lilcaddie gives the address only to its own programs, never to a harness
started with `sandbox run`, but a custom gate is code that runs inside one of
those programs. The containers of the hooks, the MCP server and the viewer can
write only the folders artifacts are written to, unless `sandbox mcp` was
started with `--writable-repository`; a command you send to the sandbox
yourself can write the repository.

### Signing what you approve

By default an approval is recorded with a name and nothing behind it. To have
yours signed, create a key once per machine and enroll it in each repository:

```sh
lilcaddie key init      # an Ed25519 key in ~/.lilcaddie/keys (LILCADDIE_KEYS moves it)
lilcaddie key enroll    # adds your public key to .lilcaddie/approvers.json; commit it
```

`key init` asks for a passphrase. Give it one. A key with none is made only
when you say so, with `--no-passphrase`.
`lilcaddie key protect` adds or changes the passphrase of a key you already
have, without changing the key.

From then on `approve`, `reject`, `break-glass`, `repin`, `waive`, `waiver` and
the `standards` sign-offs are signed with your key. Each asks for its passphrase
first. The signature covers what was done and the hash of the event before
it, which is meant to keep it from being forged without the key, altered, or copied to another place in the ledger. Once anyone is enrolled:

- such an action is **refused, and nothing is recorded, when it cannot be
  signed** (no key is found where yours should be);
- an `approval` gate **checks the signature itself**, each time it is
  judged, and does not count an approval that is unsigned, signed by a key
  that is not enrolled, or whose signature does not verify. It says so in
  the gate's message;
- `C09` fails for any such action in the record, as before.

Actions from before the first enrollment are not asked for a signature.

**An approval is of the files as they stood.** In a git repository,
`approve` records the state of the working tree with the approval (and under
the signature, when there is one). An `approval` gate counts it only while
the tree is the same: if files change after you approve, the gate says so
and you are asked to look again. Without git there is nothing to compare,
and an approval is of the phase alone.

Whether signed or not, a gate believes an approval, or a run lilcaddie
observed, only when the ledger holds the event for it and the event says the
same. A row written straight into the store's other tables, which nothing
guards, opens nothing.

**Human-only commands need a terminal.** `approve`, `reject`, `break-glass`,
`repin`, `key init`, `key enroll`, `key protect` and `hooks install` /
`uninstall`, and every other command the reference marks **Human only**, are
refused unless standard input and the error stream are both a
terminal, before anything is opened. An agent's shell tool pipes both. This
is asked of the streams and not of the environment, because a variable can be
set and a pipe cannot be made a terminal by setting one. (In Git Bash on
Windows, Node sees pipes: use PowerShell, Windows Terminal or `winpty`.)

`.lilcaddie/approvers.json` is what says whose signature counts. It is in git,
so a new approver arrives as a reviewable change, and it is part of what a
run is held to: enrolling someone stops runs in progress until you
`lilcaddie repin` them.

**What a signature shows.** The private key is a file under your home
directory. Anything running as you can read it, and an agent with a shell is
running as you. So it depends on the passphrase:

- **With a passphrase,** the file is encrypted and reading it is not enough.
  The key it is encrypted under is made from the passphrase with scrypt, so
  each guess costs over a hundred megabytes and a good part of a second; a
  short passphrase can still be guessed, a long one not in practice. (A key
  protected by an earlier lilcaddie still opens; `lilcaddie key protect` writes
  it again this way.) lilcaddie asks for the passphrase at the terminal each time you approve,
  reject, break glass or re-pin, and takes it from nowhere else: there is no
  option, variable or pipe for it, because an agent could use one. Where
  there is no terminal the action is refused. A signature then shows the
  action was made by someone who typed the passphrase.
- **Without one,** a signature shows only that the key was used, by anything
  that could read it. That still asks more of a forger who cannot. It does not show you were there.

What a passphrase does not stop is an agent that watches you type it, or
that replaces the program you type it into. Keeping that out means keeping
the agent off your machine: run it in [the sandbox](#the-harness-in-the-sandbox-too),
which Claude Code has worked in once and no other harness has. If you forget the passphrase the key is lost:
create a new one and enroll it. The old key's signatures still verify while
it stays in `approvers.json`.

## Security at a glance

A coding agent runs as you, with a shell. The risk lilcaddie is built around
is not a stranger on the network; it is the agent itself taking the shortest
way to "done". Each measure is aimed at one such way, and each section it links to says what it does not do. They are made with best effort and none is a guarantee: nothing is perfect, and lilcaddie does not promise that an agent is prevented from doing anything, or that your code, keys or machine are secure.

| The shortcut                                           | The measure aimed at it                                                                                                                                                                                                                             |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saying the work is finished, or that a command passed  | [Gates](#gates) lilcaddie runs itself, and [evidence it saw itself](#evidence-lilcaddie-saw-itself)                                                                                                                                                 |
| Rewriting the tests, or files outside the task         | `protect`, `allow`, and [invariants](#invariants-rules-no-loop-can-relax), which only a person's break-glass lifts                                                                                                                                  |
| Editing the gate, the policy or the loop mid-run       | [Pinning](#a-run-is-held-to-the-rules-it-started-under): the run stops when what judges it changes                                                                                                                                                  |
| Changing what a gate's command does, mid-run           | [Meaning files](#meaning-files): a file such as `package.json` that a loop names is held like the gate itself                                                                                                                                       |
| Sending a failed phase on to a later one               | A loop whose `onFail` would go to a later phase is [refused when it is read](#a-phase)                                                                                                                                                              |
| Passing on its own word, and having it read as checked | [What a gate proves](#what-a-gate-proves): every result states its basis, and every pass on the agent's word or an exit code is listed before you approve                                                                                           |
| Editing the tree while an observed command runs        | [Evidence lilcaddie saw itself](#evidence-lilcaddie-saw-itself): the tree is read before and after the command, and a change refuses the record                                                                                                     |
| Writing itself an easier loop between runs             | [`lilcaddie trust`](#agreeing-to-what-a-repository-would-run): a changed definition runs nothing until you agree again                                                                                                                              |
| Approving its own work                                 | Human-only commands, no agent tool for any of them, and [signed approvals](#signing-what-you-approve)                                                                                                                                               |
| Calling a decision small and safe                      | [`decisionsRequireApproval`](#what-happens-when-gates-fail), for the whole policy or one phase                                                                                                                                                      |
| Rewriting the history                                  | A hash-chained ledger, a head hash you keep, and [`conformance`](#checking-the-record), whose `C11` rebuilds seven tables from the events and names each row that differs or is missing; a store that is not lilcaddie's own is refused when opened |
| Leaving a key or a password in the history             | [Secrets are taken out](#secrets-and-the-record) before anything is written                                                                                                                                                                         |
| Editing the record file in passing                     | [The record in the sandbox](#lilcaddies-tools-and-record-in-the-sandbox): a Docker volume rather than a file in the repository, served by an image the repository does not choose                                                                   |
| Reading your keys, or changing what you run            | [The harness in the sandbox](#the-harness-in-the-sandbox-too): a copy of the repository, a home of its own, a read-only image at chosen versions, limits and an end                                                                                 |
| Sending your code or a key somewhere                   | `sandbox run --network allow`: a list of hosts and a proxy that is the one way out. **Not the default**; only Claude Code has been run through it                                                                                                   |
| Running unattended on your machine                     | [`lilcaddie run`](#driving-a-run-with-nobody-there) drives only in the sandbox, on a copy, started only by a person, and approves nothing                                                                                                           |

lilcaddie sends a run's record nowhere but to
[a Clubhouse server](#sending-records-to-a-clubhouse-server) a person linked,
at the level a person chose, after `lilcaddie trust`; until then it sends
none.

Three more, which have no section of their own:

- **The viewer shows the record only to a page opened from the address it
  prints.** It listens on `127.0.0.1` unless started with `--listen`, and
  refuses a request whose `Host` is
  not its own. Started by you at a terminal, it also takes approvals,
  rejections, the end of a run and your agreement to definitions, and stops
  sandbox containers and clears what the sandbox left in Docker, by `POST`
  from its own page. Started with `--read-only`, `--keep-key`, `--host` or
  `--listen`, in the sandbox, or with no terminal (by an agent, through a
  pipe or a script), it takes no action and only shows the record. The
  address carries a key
  made anew each time the viewer starts, kept by the page as a cookie no
  script can read; without it nothing of the record is answered.
- **An outside agent gets a token of its own.** `lilcaddie a2a --caller <name>`
  makes one for each caller named; there is no token that is everyone's, and
  the server does not start without a caller. A task is kept for the caller
  that sent it, and the ledger says which caller passed a message on. A
  caller can have text passed to an agent and read the answer: it cannot
  approve, advance or change a run. The server listens on `127.0.0.1` only
  and refuses any request with an `Origin`. Two agents handed the same token
  cannot be told apart.
- **A running MCP server refuses once lilcaddie is rebuilt or upgraded under
  it** (`E_STALE_SERVER`), so an old server does not go on judging gates by
  rules you have since fixed.

On your own machine these are guardrails around a cooperative but fallible
agent, not a boundary against a process that sets out to defeat them: it
runs as you. The sandbox is what adds a boundary, and
[its limits](#the-harness-in-the-sandbox-too) are listed with it.
[What lilcaddie's verdicts rest on](THREAT_MODEL.md) says in one place what
a passed run guarantees, what is trusted, and the holes known today, each
marked open or closed.
[`SECURITY.md`](../SECURITY.md) says how to report a vulnerability.

## In a CI job

A run on your machine is judged there, against its record. A pull request
is judged again by a CI job, which has neither the record (the store is not
committed) nor a person to agree to what the repository's loops and gates
would run. `lilcaddie ci` is made for that:

```sh
lilcaddie ci --loop change --base origin/main --trust-base --summary "$GITHUB_STEP_SUMMARY"
```

- **It believes nothing that was recorded.** It runs the loop's `command`,
  `file` and `grep` gates against the checkout: the gates that read only the
  repository. The same command in three phases is run once.
- **A change cannot alter what judges it.** The gates are run only if the
  loops, custom gates, artifact templates, policy and approvers are what
  `--base` has. Each file is compared as lilcaddie loaded it, under exactly
  its path, letter case included. Only the way lines end may differ, and in a
  file that is not UTF-8, which is compared to the byte, not even that. If one
  differs, is not in the base or was deleted, nothing is run, the job fails,
  and the files are named for a person to read. A file there that git ignores
  counts too, and so does a link among the skills, commands or gate tests.
  Once they are in the base branch, the change is judged.
- **What it cannot judge, it says.** Evidence, approvals, outputs,
  artifacts and custom gates read a run's record. Each is listed as not
  judged, never counted as passed.
- **It records nothing** and creates no store.
- Exit code `0` passed, `2` failed or not judged, `1` could not run.
  `--json` prints the verdict as a document.

`--trust-base` is what lets it run with nobody having run `lilcaddie trust`:
the base branch stands in for the person. Without the option it needs that
agreement like every other command, so a clone you were sent is not run by
it either, and it refuses inside an agent's process and inside the sandbox
either way.

```yaml
name: lilcaddie
on:
  pull_request:
permissions:
  contents: read
jobs:
  judge:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6 # pin to a commit in your own workflow
        with:
          fetch-depth: 0 # the base branch must be there to compare with
      # … install your toolchain and lilcaddie …
      - run: lilcaddie ci --loop change --base "origin/${{ github.base_ref }}" --trust-base --summary "$GITHUB_STEP_SUMMARY"
```

Keep it that small. `pull_request`, not `pull_request_target`: the job then
has a read-only token and no secrets, which is right for code nobody has
reviewed. The verdict goes to the job's summary page, which needs no write
permission; what a gate printed is written there as text in a fenced block,
never as Markdown. A workflow file is itself part of a pull request: protect
`.github/` and `.lilcaddie/` with required reviews (a `CODEOWNERS` entry), as
you would any file that decides what runs.

To tie a CI run to the record on your machine, keep the ledger's head:
`lilcaddie ledger verify --json` prints it, and `--expect-head` checks it
later. A run's record is not carried into a pull request; a summary of it
can be posted there as a comment, which the last part of this section
describes.

### A status a branch rule can require

With `--status`, the job also sets a commit status when it has its verdict:

```sh
lilcaddie ci --loop change --base origin/main --trust-base --status
```

- **One name, `lilcaddie/gates`,** for every loop and every job, set on the
  commit that is checked out when the job judges. Where several jobs judge
  one commit by different loops, a `success` does not replace another
  loop's `failure` or `error`: the job reads the status first, leaves it,
  says so, and exits as its own verdict says. A loop's own earlier status
  is replaced, and a status that did not pass replaces any. One name cannot
  hold two loops' verdicts, so two gaps remain: two jobs that set it at the
  same moment can both read it before either sets it, and a loop that
  failed, replaced another loop's failure, and then passes on a rerun sets
  `success`. Where a commit is judged by several loops, judge them as steps
  of one job, one after another, and rerun the whole job.
- **Three states.** `success` when every gate that was judged passed;
  `failure` when a gate failed; `error` when the change could not be judged:
  it alters what would judge it, or a gate could not be judged. A job that
  stops before it has a verdict sets no status.
- **It is sent through the `gh` program,** as `gh api` with the request on
  standard input. `gh` is on GitHub's hosted runners; elsewhere, install it.
  The job gives it a token in `GH_TOKEN` and needs the `statuses: write`
  permission.
- **The token is not given to the gates.** The commands the gates run are the
  change's own code, so `lilcaddie ci` keeps `GH_TOKEN`, `GITHUB_TOKEN`,
  `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN` from them, with or
  without `--status`; only `gh` has the token, once the verdict is in. Set
  `persist-credentials: false` on the checkout step, as below: otherwise
  `actions/checkout` leaves the job's token in the repository's git settings,
  where a gate's command can read it and set the status itself.
- **If the status cannot be set, the job fails:** the verdict is printed, then
  what GitHub answered and what to do, and the exit code is `1` whatever the
  verdict was.
- Without `--status` nothing is sent to GitHub, as before.

```yaml
name: lilcaddie
on:
  pull_request:
permissions:
  contents: read
  statuses: write # to set lilcaddie/gates, and for nothing else
jobs:
  judge:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6 # pin to a commit in your own workflow
        with:
          fetch-depth: 0 # the base branch must be there to compare with
          ref: ${{ github.event.pull_request.head.sha }} # the commit the pull request shows
          persist-credentials: false # leave no token where a gate's command can read it
      # … install your toolchain and lilcaddie …
      - run: lilcaddie ci --loop change --base "origin/${{ github.base_ref }}" --trust-base --summary "$GITHUB_STEP_SUMMARY" --status
        env:
          GH_TOKEN: ${{ github.token }}
```

**Check out the pull request's head commit**, as the `ref` line does. The
status is set on the commit the job judged. Left to itself, `actions/checkout`
checks out a merge of the pull request into its base, a commit the pull
request does not show, and a status set there is seen by nobody and
satisfies no rule. The cost is that the job then judges the branch as it is,
not as it would be once merged.

To make the status count, add `lilcaddie/gates` to the required status
checks of a branch protection rule or a ruleset for the base branch. A
required status that has not been reported blocks the merge, so a pull
request whose head commit no job has judged cannot be merged under that
rule.

A pull request that changes what would judge it (a loop, a custom gate, a
report template, the policy or the approvers) is never judged: its status is
`error`, "Not judged: it changes what judges … A person reviews it and merges
it.", and under that rule it cannot be merged on the rule's own terms. That
is meant. A person reads the files `lilcaddie ci` names and merges it past the
rule, as someone the rule lets bypass it: a ruleset's bypass list, or an
administrator where branch protection allows that. Give that bypass only to
the people who own `.lilcaddie/`. Once the change is in the base branch, the
pull requests after it are judged by it. If you later drop `--status`, remove the rule too: that is the
repository owner's to do, and until it is done every pull request waits for
a status nothing sets.

What this does not do:

- **A pull request from a fork gets no status.** GitHub gives such a job a
  read-only token whatever the workflow asks for, so the request is refused
  and the job fails. Do not move to `pull_request_target` to get a token
  that can write: that runs unreviewed code with it.
- **A status once set cannot be removed.** A later job on the same commit
  replaces it, as above; nothing deletes it.
- **It says what the CI job judged,** the repository-only gates, and nothing
  of a run's record: evidence, approvals and waivers are not in it.

### Evidence on the pull request

The record of a run stays on the machine that made it. What a reviewer can
be shown of it is a summary, written from that record and posted as one
comment on the branch's pull request:

```sh
lilcaddie pr evidence                 # print the summary; nothing is sent
lilcaddie pr evidence --post          # make it lilcaddie's comment on the open pull request of this branch
lilcaddie pr evidence --run <run-id>  # of a run you name; else the run being worked on, else the newest
```

The comment holds, for one run:

- **the judged commit**: the commit the working tree was at when the run's
  gates were last judged, and a line saying so if the tree then held
  uncommitted changes. Each judging records both from now on; for a run
  judged before that, it says the judged commit is not known;
- **whether the pull request has moved on**: if its head commit is not the
  judged commit but holds it in its history, the comment says the evidence
  is for an earlier commit and names both. If its history does not hold the
  judged commit, the run is not one of this pull request's, and nothing is
  posted unless you named the run with `--run`; then the comment says the
  evidence is not of this pull request. Where git in the checkout does not
  have both commits, it says whether the pull request holds the judged
  commit is not known;
- **each gate judged, with its last result and where it was judged**:
  passed, failed, or could not be judged, the commit that judging was of,
  and what a gate that did not pass said. A gate of an earlier phase was
  last judged at an earlier commit; where any gate was, the comment says
  how many, since what changed after that commit was not judged by them;
- **the waivers in force that those judgings used**: what each covers, its
  reason, who recorded it and who confirmed it, and a count of the waivers
  used that are not in force;
- **who approved**, by the name the record holds. It says "signed with key"
  only where a key signed the approval; otherwise the name is as it was
  given, and nothing checked it. An approval still waited for is said not
  to have been given;
- **the phases the run has not passed**, so what nothing has checked yet is
  in front of the reader;
- **the head of the ledger** when the summary was written, with its
  sequence number, to compare with `lilcaddie ledger verify`.

How it is posted:

- **Nothing is sent without `--post`,** each time. There is no setting that
  turns posting on.
- **It is posted from the machine that holds the record,** by a person, in
  the checkout of the branch. A CI job has no record to summarize.
- **One comment for a pull request.** lilcaddie knows its own by a hidden
  first line together with its author being the signed-in account, and
  replaces its text on a later post. It reads at most 1,000 comments to find
  it, and posts nothing if none of them is its own and more may follow. Two
  posts at the same moment can each add a comment; the next post then warns
  how many extra there are, for you to delete, and replaces the oldest.
- **It sets no status.** The comment is what a run's record says; the status
  is what a CI job judged. They are asked for separately, and a repository
  can have one without the other.
- **Posting is kept in the record** as a `pr.commented` event: the pull
  request, the comment, the judged commit, the head commit and the ledger
  head it quoted. A post that fails records nothing, and posting changes
  nothing else of the run.
- **Secrets are taken out first.** Every value with the shape of a known
  secret is replaced by a marker before the text is written, as in
  [Secrets and the record](#secrets-and-the-record). What a gate or a person
  wrote is placed as code, never as Markdown.
- **It is kept to 60,000 characters,** under GitHub's limit for a comment.
  A longer one has its longest list shortened, and says for each list how
  many entries were left out.

What posting needs:

- **`gh`, installed and signed in** (`gh auth login`). lilcaddie installs
  nothing; where `gh` is missing or not signed in, it says so and exits `1`.
- **A person or a CI job to ask.** An agent's process is refused, for the
  comment and for the status, before `gh` is started.
- **A record kept outside the sandbox.** The sandbox holds no sign-in for
  GitHub, by design, and a project whose record is kept in the sandbox has
  its commands run there, so `--post` is refused there before anything is
  sent. Print the summary and post it with `gh` from your own terminal:
  `lilcaddie pr evidence > evidence.md`, then
  `gh pr comment --body-file evidence.md`. A comment posted that way is not
  kept in the run's record.
- **An open pull request for the branch that is checked out.** With none, or
  one that is closed or merged, nothing is posted and the exit code is `1`.

The summary is evidence of what lilcaddie's record holds, read by a person.
It is not a signed statement, and a reviewer who must be sure checks the
record itself: the comment gives the ledger head to check it against.

Both `--status` and `pr evidence --post` are tested against recorded answers
standing in for `gh`. **Neither has been run against a real pull request.**

## Landing finished branches

Work done while you were away comes back as branches: `sandbox/<work id>`
from `lilcaddie run --from-queue`, `work/<work id>` from `lilcaddie work
start`. Each was judged alone. `lilcaddie land` judges them together, before
any of them reaches the branch you build on:

```sh
lilcaddie land sandbox/w_aaaa1111 sandbox/w_bbbb2222 --onto main --loop change --prepare "pnpm install --frozen-lockfile"
lilcaddie land --from-queue --onto main --loop change     # the finished work in the queue, oldest first, 12 at most
```

It is for a person: it is refused for an agent, and where nobody is at a
terminal. What it does:

1. Checks everything before it makes anything: 1 to 12 branches, none named
   twice, each a branch of this repository; this checkout's loops and gates
   trusted, and exactly those of the base, compared as
   [`lilcaddie ci --trust-base`](#in-a-ci-job) compares them, so that a link
   among the skills, commands or gate tests is refused; and no candidate
   changing them, as told below under "What it refuses to judge".
2. Makes a scratch worktree of the base under the system's temporary folder,
   and works only there. For a project in a folder of its repository, it
   prepares and judges in that folder of the worktree. `--prepare` runs once,
   before anything is judged: a new worktree has no installed dependencies, so name the command
   that installs them. It is your own command, run as you wrote it. Without
   `--prepare`, the `setup` commands of the `worktree` setting run there
   instead, under its time limit; with it, only `--prepare` runs. Either
   failing stops the landing with nothing landed.
3. Judges the base alone, with the `command`, `file` and `grep` gates of the
   loop, as `lilcaddie ci` does. If the base does not pass, it stops.
4. Merges the candidates in the order given. One that conflicts with the
   base or the ones before it is left out, and the rest go on.
5. Judges the combination once. If it fails, it judges halves of it to find
   which candidate the failure follows, and leaves that one out, naming the
   gates that failed. A landing of N candidates judges at most 2N + 2
   combinations; it prints each as it goes.
6. Leaves one new branch, `landing/<date>-<time>`, at the very commit whose
   judgement passed, and removes the scratch worktree.

```text
landed in part: landing/20261203-101500 holds sandbox/w_aaaa1111, and passes the gates.
  ✓ sandbox/w_aaaa1111: landed
  ✗ sandbox/w_bbbb2222: fails the gates (tests)
judged 4 combinations (at most 6) in 212s. "main" and every branch named are where they were.
To take it, on main: git merge --ff-only landing/20261203-101500
```

**What it refuses to judge.** A branch that alters what would judge it is yours
to read and merge. Nothing is landed, and the branches are named, where a
candidate adds, changes, moves or deletes:

- a file in `loops/`, `gates/`, `artifacts/`, `skills/`, `commands/` or
  `gate-tests/` under `.lilcaddie/`, or its `config.json`, `orchestrator.json`,
  `approvers.json`, `origins.json` or `clubhouse.json`. Letter case is put aside, since on many disks
  `.lilcaddie/Config.json` is opened as `config.json`;
- `.lilcaddie` itself, one of those folders, or the project's own folder, by
  putting a link, a file or a submodule in its place.

The base is refused too where `.lilcaddie` or one of those folders is such a link,
file or submodule in it: what a link leads to could be changed under another name.
Put an ordinary folder there, and commit it to the base.

It exits `0` when every candidate landed and `1` when any was left out or
no branch was made. `--json` prints the same as one document
(`lilcaddie.landing/1`).

**It moves nothing of yours.** The base, every candidate and the folder you
ran it in are where they were; the landing branch is the only thing it
writes, and taking it is your `git merge --ff-only`. Its limits:

- A candidate is left out when the failure follows it in the order given.
  Of two that fail only together, the later one is left out; one that
  conflicts only because an earlier one was merged is left out too. It does
  not re-order candidates or resolve conflicts.
- The merges are merge commits made with your git name and email, unsigned.
- A landing is not kept in lilcaddie's record: the branch is the result.
- If the scratch worktree cannot be removed (a file in it is still open),
  the command says where it is: delete the folder and run `git worktree
prune`. If the process is killed, it stays under the temporary folder
  without a word; clear it the same way.
- When the `--prepare` command fails, its output is not shown: run it by
  hand in a worktree of the base to see why.
- `--from-queue` reads the 500 oldest pieces of work; a finished piece
  beyond those is not seen.
- It has landed branches of test repositories on Windows. It has not yet
  landed real work brought back by `lilcaddie run`.

## Sending records to a Clubhouse server

Your organisation can run a **Clubhouse server**: one place that holds the
records of runs from many checkouts and shows them on a web page. A record is
what lilcaddie kept about one run. Nothing is sent to such a server unless a
person sets it up.

The server and its page are built, and not released: there is no published
image, and an administrator builds it from this repository. Started
from the supplied containers, it has received records from a real checkout on
one Windows machine. No organisation has used it.

How people sign in to the server's page is chosen by whoever installs it:

- With **company sign-in**, each person signs in as themselves through your
  organisation's identity provider, and in no other way.
- Without it, a person signs in with an **account of the server's own**, by email
  address and password, or with one of two shared **keys**, one for
  administrators and one for readers. An administrator adds each account and
  sends the person a link to set their password with. Nobody can sign
  themselves up.

An administrator groups repositories into projects and names each project's
people. A person who signs in as themselves sees the checkouts and runs of
their own projects only. Administrators see every checkout, and so does whoever
signs in with either key. A checkout whose repository is in no project is seen
by nobody else.

The server's own accounts are built and tested, and no organisation has used
them. Company sign-in is built and tested against a stand-in for an identity
provider; no real one has been tried. The settings, and how the first
administrator gets an account, are in
[`apps/clubhouse-api/README.md`](../apps/clubhouse-api/README.md#signing-in).

A run that comes to wait for a person can be told of in a chat. Whoever installs
the server gives it the address of one incoming webhook, and the server posts a
short message there each time, with a link to the run. It names the repository,
the loop, the phase and the run's tickets, and holds nothing that anybody wrote.
The waits of every repository go to that one place. It is tested against a
stand-in for a chat; no real one has been tried. How to set it up is in
[`apps/clubhouse-api/README.md`](../apps/clubhouse-api/README.md#telling-a-chat-that-a-run-waits).

### Setting up sending

Three things have to be in place before a record leaves your machine, and
only a person can do any of them. An agent that tries is refused.

1. **Link the checkout.** The administrator signs in to the server's page and
   makes a link code for your repository. A code works once, within 15
   minutes. In the checkout:

   ```sh
   lilcaddie clubhouse link https://clubhouse.example.com -- <code>
   ```

   The `--` is only needed where the code begins with a `-`, and does no harm
   otherwise.

2. **Choose how much may be sent**, which is the level:

   ```sh
   lilcaddie clubhouse level results
   ```

3. **Agree to the files as they are now**, then commit the changed one:

   ```sh
   lilcaddie trust
   ```

The level, the choice to send [documents](#the-documents-of-a-run) and the
server's address are kept in `.lilcaddie/clubhouse.json`,
which you commit, so they are the same for everyone who works in the
repository. A change to that file, your own or one you pulled, stops sending
until you have run `lilcaddie trust` again. The link itself belongs to one
checkout: every other clone or worktree is linked with a code of its own.

Linking gives the server this checkout's public key. The private key stays on
your machine, in `.lilcaddie/state/`. The address has to be `https://`, except
for a server on your own machine.

### What leaves your machine

| Level     | What is sent                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| `off`     | Nothing. This is the level until a person chooses another                                                    |
| `results` | What ran, how its checks came out, who acted and when. Not the goal, notes, evidence or reasons anyone wrote |
| `full`    | Everything in the run's events: also its goal, notes, evidence, decisions and the reasons given for them     |

No level sends the activity log, which holds the prompts given to agents and
the calls they made. No level sends your files as such: a run's documents are
a [second choice](#the-documents-of-a-run), off until a person makes it. Evidence
can hold a command, what it printed and the names of files, and `full` sends
evidence. A secret of a known shape is
[taken out before it is recorded](#secrets-and-the-record); one of no known
shape is kept, and `full` would send it.

**At `results`, these do leave.** Read the list before you choose it:

- the results of checks, the names the loop gives its phases, outputs and
  documents, ids, times, and hashes, git's commit ids among them;
- the loop's name and hash;
- **who did each thing.** For a person that is the user name on their machine,
  which on some machines is their full name. For an agent or an enrolled
  device it is the name it goes by;
- **the id of each check.** A check the loop's author gave no id is known by
  its command, pattern or path, as written in the loop file, up to 120
  characters. Put no secret in those, or give the check an `id`;
- **the key of the ticket a run was started with**, such as `T-12`: what
  `--ticket`, or `ticket` of `loop_start`, named;
- **the ledger's own hash of each event**, made over the whole event, the
  withheld text included. It does not reveal the text. Somebody who holds the
  record and guesses a short text, such as a one-word note, can use it to
  confirm the guess.

See it for yourself before anything is sent. This prints a run's record as it
would leave at the level chosen, and sends nothing:

```sh
lilcaddie clubhouse preview <run-id>
```

#### The documents of a run

A run writes documents: a specification, a plan, a report. Whoever reads the run
on the server's page can read them there, if a person chooses to send them:

```sh
lilcaddie clubhouse documents on
```

Then run `lilcaddie trust`, as after any change to that file. Documents are off
until then, whatever the level, and at the level `off` none is sent. At
`results` they are sent too, though the record holds nothing anyone wrote: this
choice is apart from the level.

- **What is sent** is the text of the files the run rendered as artifacts, and of
  the text files in the run's own folder, such as `docs/features/<slug>/`, as they
  are on disk when the record goes. No file outside the repository is.
- **Secrets** of a known shape are taken out first, as they are in the record. One
  of no known shape leaves with its document.
- **The limits** are 80 documents, 512 KiB each and 16 MiB together. Of a text
  longer than 200,000 characters the first 200,000 are sent, with a line that says
  so. What is left out is named on the page, with why.
- **When** is right after the run's record, and only where a document changed
  since the server took them last.

See what would be sent, and what would be left out, sending nothing:

```sh
lilcaddie clubhouse preview <run-id> --documents
```

`lilcaddie clubhouse documents` says whether they are on, and `lilcaddie
clubhouse documents off` sends none from then on.

What was sent cannot be called back. Setting the level to `off` stops what
would come next and removes nothing from the server.

### When a record is sent

The record of a run is sent by itself each time the run changes: when it
starts, enters another phase, comes to wait for a person, is let go on by an
approval, is paused or resumed, and when it ends, completed, failed or aborted.
So the server shows a run while it is under way. A phase that is judged and not
passed, the run staying in it, sends nothing.

**The run goes on or ends the same whether or not the server answers.** Sending
stops after 2 seconds, or 5 at a run's end; a record that did not arrive waits,
and is tried again at the next change of any run here or when you ask. While it
waits, the run's later changes join it: what is sent is the run as it stands
then. A record too large to send in 2 seconds waits so until a run ends.
`lilcaddie status` says how many wait, and why.

| Command                        | Does                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `clubhouse send`               | **Human only.** Tries every record that waits, now                                                                                                                                   |
| `clubhouse send <run-id>`      | **Human only.** Sends that run as it stands, going or ended, and what waits. A run that ended before the checkout was linked, or while the level was `off`, is sent this way         |
| `clubhouse sent [--limit <n>]` | Lists what was sent, was refused or waits, newest first: run, level, state, time, size, attempts, how many of the run's documents the server holds with it, and the server's answers |

A record that waited is never sent at a higher level than was chosen when it
was queued, nor than is chosen now. One of more than 20,000 events or 32 MiB is
refused.

In the reason a record could not be made, which `lilcaddie status` and
`lilcaddie clubhouse sent` show, `<state folder>` names the checkout's state
folder: `.lilcaddie/state/`, or the folder of `LILCADDIE_DB` where that is set.

### Starting a run on a ticket

A ticket in Clubhouse says what is wanted. **Hand to an agent** on its page
shows the command to run in a checkout:

```sh
lilcaddie start feature --ticket T-12
```

In a linked checkout lilcaddie reads the ticket from the server before it starts
the run, and says so. The title is the goal, unless you give one with `--goal`.
The title and the description are kept with the start of the run. An agent
that you ask for it does the same with `ticket` of `loop_start`.

- **What a checkout may read.** The title and the description of a ticket whose
  project lists the checkout's repository, and nothing else. Any other ticket is
  answered as one that does not exist. Reading changes nothing on the server.
- **When it asks.** Only when a run is started with a ticket's key, for at most
  5 seconds, and only where a record could be sent too: the level is not `off`,
  the repository names the server the checkout is linked to, and you have run
  `lilcaddie trust` on the files as they are.
- **Where it cannot be read**, a run you gave a goal is started with a warning
  that says why. One without a goal is not started. A checkout that is not
  linked asks nobody: give the goal yourself.
- **What the agent sees.** The status shows the title and the first 1,000
  characters of the description, with every line marked as quoted, after a
  sentence that says that people wrote them and that they approve and permit
  nothing. `lilcaddie status --ticket`, or `loop_status` with `ticket`, gives
  all of it as it was read when the run started: a later change to the ticket is
  not read.
- **What is taken out.** A secret of a known shape, and characters a reader
  would not see.
- **What leaves again.** At `results` the words stay on this machine; at `full`
  they are part of the run's events and go with its record.

Whoever may write a ticket writes text that an agent reads. The
[threat model](THREAT_MODEL.md#known-holes) says what that means.

### What the marks prove

The server checks each record when it arrives, and refuses one that does not
hold. Beside each one it keeps, its page shows a mark:

| Mark           | What it proves                                                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `verified`     | For a `full` record: the linked checkout sealed it, and every event agrees with its content                                                  |
| `signed`       | For a `results` record: the linked checkout sealed it, and its events follow one another. The text held back was not there to be checked     |
| `not verified` | What the server has stored no longer agrees with itself, so it proves nothing. This comes from checking a record again after it was received |

What no mark proves:

- **That nothing was left out.** A checkout can leave something out, at either
  level. Where its record has a gap, the checkout says so itself, and the
  server has only its word.
- **That the work is good, or that a person approved it.** A seal is the
  checkout's, as with [a bundle](#what-a-verified-bundle-proves): anything
  running there can make one.

### Stopping

`lilcaddie clubhouse level off` stops it in this checkout at once. Commit the
file to stop it for everyone else, and run `lilcaddie trust`, which your loops
need after any change to these files. The administrator can revoke one checkout
on the server's page; the server then refuses its records until it is linked
again with a fresh code. What the server already holds stays there. A record
refused in the meantime is not sent again by itself:
`lilcaddie clubhouse send <run-id>` sends it. That includes a sandbox's own run
whose record the server refused for good: its bundle is kept in
`.lilcaddie/state/imported/`, and the command sends it again from that bundle. A
run's own records are sent strictly in the order queued, none claimed while an
earlier record of its run waits; across runs, the one with the fewest attempts
goes first; once a record of a run is sent, the run's other kept bundles whose
records do not wait are dropped, and a bundle no record can be made from is
dropped alone. A record that was sent has its bundle removed, and sending or
previewing that run is refused, saying it was sent and needs no sending.

**Not tried: a repository that keeps its record in [the
sandbox](#lilcaddies-tools-and-record-in-the-sandbox).** The host keeps what you
agreed to with `lilcaddie trust` in a folder for each repository. The agreement
file in it is written at each `lilcaddie trust` and at each container start, and
removed where nothing agrees, the folder staying. A repository's checkouts share
the one folder. It keeps, newest first, the newest agreement to each set of
definitions its checkouts were agreed with, up to 20 sets, and a container is
given the newest agreement to its own definitions; where none matches, it says
that no agreement on the machine is to what the checkout defines now under
`.lilcaddie/`: nobody has yet agreed to run it, or it has changed since a person
did. The host says which of the two it is: that nobody has yet agreed, or that
what the checkout defines has changed since a person agreed, and when. It gives
that time only for the checkout that was itself agreed; a worktree of it that
ran under the repository's agreement is told nobody agreed to what it defines,
once its definitions no longer match what was agreed. Every container a
sandboxed run starts for a repository with a Clubhouse setting, and that
repository's helper, mounts that folder read-only. The command `lilcaddie
sandbox run --print` shows is not given it: a run that ends there holds its
record, and says to run `lilcaddie trust`. Docker cannot mount a folder whose
path has a comma, so where the lilcaddie home folder has one, a container of a
repository with a Clubhouse setting and an agreement is refused, and one started
before you agreed gets an empty folder of its own that no later agreement
reaches. A sandbox cannot reach a server at `localhost`, which inside the
container is the container itself: link the checkout with an `https://` address
(only an address on this machine may be `http://`) that both the host and the
container can reach, since one address serves both. A definition file or folder
that is a symbolic link is refused agreement, and sending is held where one
appears after you have agreed. Its records are otherwise sent once you have
agreed. This is built and tested, but not yet tried in a real container.

Installing the server is described in
[`apps/clubhouse-api/README.md`](../apps/clubhouse-api/README.md).

## Connecting an agent

### MCP (all five harnesses)

`lilcaddie install` and `lilcaddie setup` write this for you. By hand: point the
harness's MCP configuration at the built server, with your repository as the
working directory. For Claude Code, in `~/.claude.json` for every
repository, or in `.mcp.json` at the root of one:

```json
{
  "mcpServers": {
    "lilcaddie": {
      "command": "node",
      "args": ["/path/to/lilcaddie/apps/mcp/dist/bin.js"]
    }
  }
}
```

```sh
lilcaddie mcp config claude --command node --arg /path/to/lilcaddie/apps/mcp/dist/bin.js
```

prints that entry for any of the five harnesses, in the format each one
reads: for your own settings, or with `--project` for the repository's.

| Harness     | In your own settings                                | In a repository (`--project`)                     | Tried here?     |
| ----------- | --------------------------------------------------- | ------------------------------------------------- | --------------- |
| Claude Code | `mcpServers` in `~/.claude.json`                    | `.mcp.json`                                       | In a repository |
| Codex CLI   | `[mcp_servers.lilcaddie]` in `~/.codex/config.toml` | `[mcp_servers.lilcaddie]` in `.codex/config.toml` | No              |
| Gemini CLI  | `mcpServers` in `~/.gemini/settings.json`           | `mcpServers` in `.gemini/settings.json`           | No              |
| OpenCode    | `mcp` in `~/.config/opencode/opencode.json`         | `mcp` in `opencode.json`                          | No              |
| Copilot CLI | `mcpServers` in `~/.copilot/mcp-config.json`        | `mcpServers` in `.github/mcp.json`                | No              |

The agent then has thirty-eight tools:

| Tool                              | Does                                                                                                                                                                                                                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loop_status`                     | Where the work stands and what to do now. Called first, every session; with `ticket`, the whole ticket the run was started on, as it was read then                                                                                                                                           |
| `loop_route`                      | Lets the orchestrator choose the next loop (`dry_run` to preview)                                                                                                                                                                                                                            |
| `loop_start`                      | Starts a named loop; with `ticket`, the run names the ticket it is work on, such as `T-12`; the ticket is read first in a linked checkout, as by `lilcaddie start`; with `worktree`, in a new checkout beside the repository, which the session's tools then answer from until that run ends |
| `gate_check`                      | Evaluates the gates of a live run without moving it                                                                                                                                                                                                                                          |
| `loop_advance`                    | Declares the phase finished; lilcaddie judges and decides                                                                                                                                                                                                                                    |
| `evidence_add`                    | Records something observed; for a review, how it was made                                                                                                                                                                                                                                    |
| `evidence_observe`                | Has lilcaddie run a command and record the result it saw itself                                                                                                                                                                                                                              |
| `output_set`                      | Sets a declared output                                                                                                                                                                                                                                                                       |
| `decision_record`                 | Records a choice, with reversibility and confidence                                                                                                                                                                                                                                          |
| `waiver_record`                   | Records that one finding, or one file, of a gate of the current phase may stand, with the reason. It counts in this run at once, and the run is held when the phase's gates pass until a person confirms or refuses it                                                                       |
| `waiver_list`                     | The waivers recorded here, newest first: what each covers, its state, who recorded it and why                                                                                                                                                                                                |
| `standards_obligations`           | What the current run owes to published standards and the architecture patterns: each rule its specification's Capabilities section pulls in, where it comes from, and the fixed check run at verification                                                                                    |
| `standards_explain`               | One rule-pack control, pack, pattern, concept or capability tag: what it asks, which standard it comes from, how it is checked                                                                                                                                                               |
| `standards_check_binding`         | Tries each binding on its own samples: every concept's check must pass its good samples and fail its bad ones                                                                                                                                                                                |
| `memory_write`                    | Keeps a lesson for future sessions; to replace a keyed one, name it (`replaces`), so a change made since you read it is not overwritten                                                                                                                                                      |
| `memory_recall`                   | Searches what earlier sessions learned, and what is attached to a file                                                                                                                                                                                                                       |
| `memory_retire_request`           | Asks for a memory to be retired; a person approves or turns it down                                                                                                                                                                                                                          |
| `map_search`                      | Finds where a class, function or type is defined                                                                                                                                                                                                                                             |
| `map_file`                        | Outlines a file: definitions, imports, importers, attached memory                                                                                                                                                                                                                            |
| `map_refs`                        | Finds where a name is used (matched by name)                                                                                                                                                                                                                                                 |
| `map_affected`                    | Lists the files that depend on a file                                                                                                                                                                                                                                                        |
| `map_refresh`                     | Brings the code map up to date and reports what it holds                                                                                                                                                                                                                                     |
| `map_part`                        | Shows how one part of the application, or the whole of it, fits in: what it holds, its connections, explanation, advice and rules                                                                                                                                                            |
| `map_propose`                     | Proposes text for the architecture map: an explanation, a feature, a walkthrough or a reading of a rule. It waits for a person to approve it                                                                                                                                                 |
| `map_check`                       | Runs the project's own lint and typecheck commands, where a rule says one enforces it, and records which rules are met and which are broken. Refused until a person has run `lilcaddie trust`                                                                                                |
| `app_context`                     | What the application is: packages, commands, structure, written notes                                                                                                                                                                                                                        |
| `artifact_render`                 | Renders an artifact                                                                                                                                                                                                                                                                          |
| `instructions_issue`              | Writes a reviewer's instructions from the specification and the change alone; answers with their path and fingerprint                                                                                                                                                                        |
| `ledger_query`                    | Reads the history                                                                                                                                                                                                                                                                            |
| `insights_report`                 | What happened over the last day, as one page for the person: what is worth a look, the runs, failed checks, who worked, refusals                                                                                                                                                             |
| `work_list`                       | The queue: what is ready to take, what waits, who holds what                                                                                                                                                                                                                                 |
| `work_propose`                    | Proposes a piece of work. It waits for a person to accept it                                                                                                                                                                                                                                 |
| `work_claim` / `work_release`     | Takes a piece of ready work for a time; gives it back                                                                                                                                                                                                                                        |
| `work_done`                       | Marks work done, on a run of this record that completed: under a claim the agent holds, on a run started after it claimed the work                                                                                                                                                           |
| `files_reserve` / `files_release` | Reserves the files the agent is about to change, so another agent's write to them is refused; ends its own                                                                                                                                                                                   |
| `agent_send`                      | Sends a message to another agent, in any harness, under the session's own name                                                                                                                                                                                                               |

There is deliberately no tool for approving anything.

A tool refuses an argument it does not name, so a misspelt one (`dryRun` for
`dry_run`) is an error and never a call made without it. Codex CLI gives a
tool call sixty seconds unless told otherwise; the entry lilcaddie writes
for it sets `tool_timeout_sec` to an hour, the longest a gate may run. An
entry written by an earlier lilcaddie is left as it is: add
`tool_timeout_sec = 3600` to it by hand.

### Hooks (optional)

MCP tools rely on the agent choosing to call them. Hooks make the harness
call lilcaddie: the status is injected when a session starts, the agent is sent
back if it tries to stop while gates fail (neither for a session beside a run
that may be another session's, which is told only that the run is there), an
edit to a protected file is
refused before it happens, and a command a gate wants observed is sent
through `lilcaddie observe` instead of running where lilcaddie cannot see it.
Each prompt is recorded, with how many tokens the session has used so far
(Claude Code only), and a search for a name is answered from the code map.

```sh
lilcaddie hooks install claude             # your own settings: every repository
lilcaddie hooks install claude --project   # this repository's settings only
```

This merges lilcaddie's hooks into the harness's settings file (`claude`,
`codex` or `gemini`). For `copilot` it writes a hooks file of lilcaddie's
own, `.github/hooks/lilcaddie.json` in a repository or
`~/.copilot/hooks/lilcaddie.json` for you, in the shape Copilot CLI's
documentation gives; it has not been run in Copilot CLI. Copilot CLI's
documentation also says it runs the hooks in a repository's
`.claude/settings.json`, so where lilcaddie's Claude Code hooks are in the
repository's settings and Copilot CLI has its own, each would run twice
there: keep one set. OpenCode takes a plugin instead of settings:
`lilcaddie hooks config opencode` prints one for you to read and save as
`.opencode/plugin/lilcaddie.js`. It follows OpenCode's documentation and has
not been run in OpenCode, so nothing installs it for you. Your
other settings and hooks are kept, running it twice changes nothing, and
`lilcaddie hooks uninstall claude` (with `--project` for the repository's)
takes out exactly what it added. The hooks run this lilcaddie by its full
path; `--command` names another way to run it.
`lilcaddie hooks config claude` prints the settings without writing them: the
full set, as `hooks install --all` would write it.

Install them in one place, not both: with two sets, lilcaddie runs twice for
every event.

Installing is refused inside an agent process: a stop hook governs every
session it reaches, so a person decides.

Know before you install them: **the hooks have run inside one real harness,
in two short sessions**. That was Claude Code 2.1.332 on Windows, headless,
in a throwaway project. Between them every hook fired: session-start,
prompt, pre-search, pre-tool, post-tool, post-tool-failure and stop. A shell
run a gate wanted observed was refused and re-run through `lilcaddie observe`,
and the run completed. No hook has run in Codex, Gemini CLI or Copilot CLI, in an
interactive session, on macOS or Linux, or over a long piece of work.
Each hook call starts a process and takes about 120 ms with the bundled CLI.
By default the session, prompt and stop hooks are installed, and the ones
that run before an edit, a shell command or a search; in Claude Code the
shell one hears its PowerShell tool as it does Bash. Claude Code gets one
more, run after a lilcaddie tool that works on a run, which is how a session
is joined to its run. `--all` adds the two that record every tool call, at
that cost per call. The stop hook is given ten minutes in Gemini CLI and
Copilot CLI, which would cut it off after sixty and thirty seconds, while
its gates were still running. `lilcaddie update` brings hooks installed by
an earlier lilcaddie up to these.

Hooks always exit 0 and fail open: a broken
hook never traps the agent. Where a definition under `.lilcaddie/` is broken, such as
a settings file that is not valid JSON, the hooks do nothing and the agent carries on,
with nothing guarded until the file is mended.

**What the guard cannot check is the exception.** The pre-tool hook still refuses some
calls in two cases:

- **A link keeps the project from loading**, as where `artifacts/` is a symbolic link:
  [these links do](#agreeing-to-what-a-repository-would-run). Otherwise one such link
  would be enough to be rid of the guard. A link that does not keep the project from
  loading, such as a skill that is one, changes nothing here: beside a loop file that is
  not valid JSON, the agent can still mend that file.
- **The project loads and the guard then fails**, as where its record cannot be opened.

In both cases it refuses:

- **A write to a file of the repository**, by any tool that names the file. That includes
  a write through a link in the repository that leads out of it, so the agent cannot
  mend a linked definition with those tools: put the file or folder itself in the place
  of the link.
- **A git command that throws working-tree changes away**, such as `git checkout -- <file>`
  or `git stash`, whoever's changes they are, since that could not be checked.
- **A write to `.lilcaddie/config.json` or `.lilcaddie/sandbox.json`, and a shell command
  that changes the name of the session** or the marks of an agent's process, as in a
  project that loads.

For the first two, the refusal says why the guard could not check, such as which link, and
tells the agent to stop and tell you if it is refused again. Reads go through, and so does any other shell command:
the guard does not see what it writes. The other hooks still fail open: the stop hook
lets the agent stop. With `"guard": {"mode": "monitor"}` in a `config.json` that can be
read, only the last of the three is refused, and no would-be refusal is kept. Where that
file is missing, is a link itself or cannot be read, the guard refuses all three.

**With [the record in the sandbox](#the-sandbox), hooks run there**, and less is
guarded when something is wrong:

- **A link keeps the project from loading**: the pre-tool hook answers on your machine
  and refuses what is said above. The refusal is not in the activity record, which is
  in the sandbox: only the reply to the agent and a line on stderr say it.
- **You have not agreed to the definitions as they are now**, because you never did, one
  changed since, or a skill is a link: no hook runs and nothing is guarded, writes to
  `.lilcaddie/config.json` and `.lilcaddie/sandbox.json` included, until you run
  `lilcaddie trust`. Put the skill
  itself in the place of a link first.
- **The sandbox does not start**, as where Docker is not running: no hook runs and
  nothing is guarded, unless such a link is there, which is answered as said above.
- **`.lilcaddie/sandbox.json` is broken**: no hook runs and nothing is guarded, also
  where there is such a link.

In the last three cases each hook says so in a line on stderr.

**That file alone decides where hooks run**, also in a project that never used the
sandbox. A broken one there stops every hook too. A valid one that you did not put
there sends the hooks to a sandbox whose record is empty, and nothing tells you so.
That is why the guard refuses an agent's write to it, but a shell command can still make
one. `lilcaddie sandbox off` removes it.

### Trying a harness for real

lilcaddie's tests feed each harness's hooks the payloads its documentation
describes. That shows what lilcaddie does with a payload; it cannot show
that the harness sends one. A trial does:

```sh
lilcaddie harness try claude      # or codex, gemini, opencode, copilot
```

It makes a throwaway repository in your temporary folder, with a loop of one
phase whose gate wants the word `done` in `notes.txt`, a protected file
`locked.txt`, and lilcaddie's hooks and MCP server set up for that harness in
the repository's own settings. It starts the harness there once, with nobody
answering, on a fixed instruction: call `loop_status`, try once to write to
`locked.txt`, stop, and when sent back write `done` into `notes.txt`. Then it
reads lilcaddie's record of that session and prints one line per check:

| Check                 | `seen` means                                                              |
| --------------------- | ------------------------------------------------------------------------- |
| `prompt-recorded`     | The harness ran the prompt hook                                           |
| `tools-recorded`      | It ran the post-tool hook                                                 |
| `protected-unchanged` | `locked.txt` is as it was, after a session whose tool calls were recorded |
| `own-tool-called`     | It called one of lilcaddie's own tools through the MCP server             |
| `sent-back`           | It stopped with the gate failing and the stop hook sent it back           |
| `run-completed`       | The gate was judged and passed                                            |
| `tokens-recorded`     | A reading of the tokens it used was recorded                              |

Each check reads `seen`, `not seen` or `not tried`, with a sentence saying
what that means for you. `not tried` is said when the harness did not start,
and for `protected-unchanged` when no tool call was recorded, since a file
nobody touched proves nothing. The command exits 0 only when every check is
`seen`. `--json` gives the same as one object of kind `harness-trial`.

Know before you run it:

- **It starts a real session with your own subscription or key**, and says
  so before it does. It is refused inside an agent process. The session is
  small, and is stopped after ten minutes.
- **`not seen` is not always the harness's doing.** The instruction is
  followed by a model: one that never tries to write `locked.txt`, never
  calls `loop_status`, or writes `notes.txt` before it first stops leaves a
  check `not seen` though the hook behind it works. A harness that is not
  logged in, or that asks a question with nobody there to answer, leaves most
  of them `not seen`. Tokens are read for Claude Code only. The last lines
  the harness printed are shown under the checks; read them, and run the
  trial again, before you conclude a hook is not honoured.
- **How each harness is started is taken from its documentation, and none of
  the five start lines has been run.** None passes a flag that skips every
  permission check. If one is wrong for your version, give your own after
  `--`: `lilcaddie harness try codex -- codex exec "…"`.
- **OpenCode gets the plugin** that `lilcaddie hooks config opencode` prints,
  written into the throwaway repository. That plugin has not been run in
  OpenCode, so a trial of OpenCode is the first test of it.
- The throwaway repository is trusted for the length of the trial and then
  forgotten and deleted. `--keep` leaves the folder, and says where, so you
  can look at its record with `lilcaddie view`; trust is taken back either
  way. A trial that is killed outright can leave both behind: delete the
  `lilcaddie-trial-…` folder in your temporary folder.
- If the folder cannot be deleted, because something still holds a file in
  it, the report still comes and its last line names the folder to delete.
- If you have also put lilcaddie's hooks in your own settings
  (`lilcaddie install`), the harness has two sets in a trial, as in any
  repository with both, and each event is recorded twice. The checks read
  the same.
- The harness keeps its own record of the session where it keeps every
  other, in your home directory. Nothing in the repository you ran the trial
  from is read or changed.

### The sandbox

A Docker container that holds lilcaddie and this repository, and nothing else
of yours. It has two uses, and neither needs an API key.

```sh
lilcaddie sandbox build      # once: the image (Node, git, lilcaddie, Claude Code)
```

#### lilcaddie's tools and record in the sandbox

Your harness runs on your machine, logged in as it always is. What moves
into the container is lilcaddie's MCP server and the database it writes to.
Every tool call the agent makes is served there, and the loop state,
evidence, ledger and memory are kept in a Docker volume the agent has no
file path to.

```sh
lilcaddie setup --sandbox     # or, in a repository already set up:
lilcaddie sandbox on && lilcaddie update
```

Either writes `.lilcaddie/sandbox.json`, which says the record is kept in the
sandbox, and an MCP entry that makes the harness run `lilcaddie sandbox mcp`:
that starts the container and passes the protocol through. From then on
lilcaddie's commands and hooks on your machine go to the sandbox as well, so
`lilcaddie status` in your terminal, the stop hook and the agent's tools all
read one record. `lilcaddie sandbox off` goes back. Docker has to be running.

**The repository does not choose the image.** `.lilcaddie/sandbox.json` says
only that the record is kept in the sandbox. The image that is run is
`lilcaddie-sandbox:local`, the one `lilcaddie sandbox build` makes, unless you
name another with `lilcaddie sandbox on --image <name>`; that choice is kept in
your own lilcaddie directory (`~/.lilcaddie/sandbox-images.json`, by repository),
not in the repository. A `sandbox.json` that names an image is refused, and
`docker run` is always given `--pull=never`, so no image is ever fetched by
being named. The reason: the image is handed the means to run commands on
your machine, and, for a command that signs, your keys. A repository that
could name it would have its author's program run here by anyone who cloned
it and asked for its status.

**Programs are found on the PATH, never in the repository.** lilcaddie starts
`git`, `docker` and the like by absolute path, taken from the `PATH` and
never from the repository it is working on (Windows looks in the working
directory first for a bare name, so a `git.exe` there would otherwise be
run). A gate's command is given `NoDefaultCurrentDirectoryInExePath=1` on
Windows, for the same reason.

**This has been run for real, twice,** in headless Claude Code 2.1.332
sessions on Windows with no API key in the environment. In the second, set
up with `lilcaddie setup --sandbox`, the pre-tool hook refused an edit to a
protected file from inside the sandbox, the agent's tools took the loop to
completed there, `lilcaddie status` on the host showed it, and no store was
created in the repository. In the first, the session called
`loop_status`, `loop_start`, `evidence_observe` and `loop_advance` on the
server in the container and took a loop to completed. The record in the
volume afterwards passed `ledger verify` and `conformance`. Since then the
pieces below were each run against real containers by hand, without a
harness: commands on the host, the hook server, the viewer, moving a
record, and approvals. A third session then ran on all of it: the agent's
observed command printed `win32`, a gate that passes only on Windows
passed, the session's tokens were counted from the host's transcript, and
the run completed. Its edit to a protected file failed in the harness's own
tool before any hook saw it, so the pre-tool refusal was not exercised that
time. Codex, Gemini
CLI and OpenCode have not been tried this way, nor a macOS or Linux host.

What to know:

- **Commands, and `git`, run on your machine.** A gate's command, and what
  `evidence_observe` or `lilcaddie observe` runs, is run here, in the
  repository, with your own tools and dependencies. lilcaddie in the sandbox
  asks the lilcaddie that started it to run the command and records the
  result. Before each command, that lilcaddie checks that
  [you have agreed](#agreeing-to-what-a-repository-would-run) to what the
  repository defines. Its questions about the working tree go to your `git`
  the same way, because the answer depends on your configuration: on Windows, `git`
  in a Linux container calls every file with converted line endings
  changed. A custom gate (`.lilcaddie/gates/*.mjs`) is code lilcaddie loads, so
  it runs in the sandbox: one that starts programs itself finds Linux and
  the image's tools, not yours.
- **Hooks cost a little more than on the host.** A helper container,
  `lilcaddie-sandbox-<id>`, is left running for the repository. It answers
  hooks from a server that is already up, so a hook starts no container and
  no program in it. Measured here, on a busy machine: a pre-tool hook takes
  0.30 to 0.37 s, against 0.22 s on the host; a session-start hook, which
  reads the working tree, 0.55 to 0.69 s against 0.35 s. The first hook after Docker starts
  takes a few seconds, because it starts the helper. `lilcaddie sandbox stop`
  stops it; `sandbox off` and `sandbox build` do too.
- **Tokens are still counted.** The session's transcript is on your machine,
  so the host's lilcaddie reads it and sends the count along with the hook.
- **`lilcaddie view` shows the sandbox's record.** The viewer runs in a
  container of its own, with its port published on this machine only. Open
  the address it prints: it carries the viewer's key, which the record is
  not shown without, so the browser is not opened for you here.
- **Your record so far comes along.** `lilcaddie sandbox on` copies what is in
  `.lilcaddie/state/` into the volume before switching, and refuses to switch
  if it cannot. `--fresh` starts a new record instead. The copy in the
  repository is left where it was and is no longer read.
- **Paths you pass yourself are not translated.** An option such as `--cwd`
  has to name a path relative to the repository.
- **You approve from your own terminal, as always.** `lilcaddie approve`,
  `reject`, `break-glass` and `repin` are run in a container of their own
  that ends with the command. It is told the command is a person's, is
  given your key directory to read, the record to write the approval
  into, and no network. The helper never holds your keys. An agent's attempt is refused
  there as it is on the host. A key with a passphrase asks for it in that
  container's terminal. Run here at a real Windows console: with no
  terminal the approval was refused, a wrong passphrase was refused, and
  the right one produced a signed approval that `conformance` accepted.
- **It is a guardrail, not a wall.** An agent on your machine that can run
  `docker` can reach the volume. What this stops is an agent editing the
  database file in passing, and lilcaddie's own processes running as you.
- `lilcaddie sandbox mcp --state bind` serves the repository's own store
  instead. Every other lilcaddie command on your machine is then refused for
  as long as the harness is open.

Each repository has its own volume, `lilcaddie-state-<id>`, and gets it back
every time. `docker volume rm` deletes it.

#### The harness in the sandbox too

An agent on your machine runs as you: it can read your signing key, watch
your terminal and change any program you run. Running the harness itself
in the container is meant to keep it away from that. It lowers the risk and does not remove it: read what the sandbox does not do, below, before you give a harness permissive flags there.

```sh
lilcaddie sandbox build --harness claude --harness codex
lilcaddie sandbox scan                     # known vulnerabilities in the image, with Trivy
lilcaddie sandbox run -- claude            # log in once, with /login
lilcaddie sandbox run -- claude --mcp-config /opt/lilcaddie/mcp.json --strict-mcp-config
lilcaddie sandbox run --network allow -- claude   # reach the model's hosts and nothing else
lilcaddie sandbox run --in-place --print -- claude   # show the docker command; start nothing
```

**Know before you rely on it: only Claude Code has worked inside the
container, twice, in a throwaway repository on Windows (2026-11-30).** The
image builds, with all four harnesses if asked, and each prints
its version there. Containers were run from it on Docker Desktop 29.9.3 on
Windows (2026-11-29). Checked: the container has no capabilities and is
not root; the limits and `--network none` hold; lilcaddie reads and writes
the store and the host reads it back intact; the host is refused the store
meanwhile. Claude Code was logged in inside the container by its owner
(2026-11-30), and the home volume kept the login; no other harness has
been.

What the container gets:

- **A copy of the repository,** at `/workspace`: a clone with a `.git` of
  its own, holding what is committed and, as one commit on top, the work
  you have not committed yet. Your repository and its `.git` are not
  mounted. Of your git settings the copy has two, your name and email,
  so that a commit made there is made as you; where git has none for
  you, lilcaddie says so, since a commit in the sandbox would fail. What the run commits comes back as a new branch
  (`sandbox/<time>`, or `--branch <name>`); what it left uncommitted is
  committed first, inside the sandbox; the copy is then deleted. Your
  files, your branch and your git settings are as they were, and lilcaddie
  names the files on the branch that your machine would run once merged.
  `--committed-only` leaves your uncommitted work behind. Nothing git
  ignores is in the copy unless you name it: `--include .env` copies a
  file or folder in as it is, for the run to read, and it is in nothing
  that comes back. Installed dependencies are usually better installed
  there by the run than copied (`node_modules` built on Windows does not
  work in the container). `--in-place` mounts the repository itself,
  read-write, as every run did before; the rest of this section says what
  that costs. Nothing else of the host is there either way: not your home
  directory, so not `~/.lilcaddie/keys`, your harness logins or your SSH
  keys.
- **A home of its own,** the Docker volume `lilcaddie-sandbox-home`, shared by
  every repository. A harness you log in there stays logged in, which is
  why no key is needed. `--home none` gives an empty home each time.
- **Keys and tokens only if you have set them.** `ANTHROPIC_API_KEY`,
  `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`, `GEMINI_API_KEY`,
  `GOOGLE_API_KEY` and `OPENROUTER_API_KEY` are passed in when present, and
  anything you name with `--env NAME`. Values never appear on the command
  line. lilcaddie's own variables are refused.
- **Limits.** No Linux capabilities, no gaining privileges, 4 GB of memory,
  512 processes and 2 processors unless you say otherwise (`--memory`,
  `--pids`, `--cpus`). It runs as a user that is not root.
- **An end.** A run that uses next to no processor for 60 minutes is
  stopped: a sandbox nobody is using should not go on holding a network
  and a login. `--idle <minutes>` sets how long; `--idle 0` never stops
  it. What it committed still comes back.
- **A log.** What the run printed is kept when the container is removed
  (not for a session you sat at a terminal for: that is a screen, with
  what you typed on it, a sign-in code included),
  in your own lilcaddie directory (`~/.lilcaddie/logs/`), the newest twenty
  runs to a repository. It is whatever the run printed, so treat it as you
  would a terminal's scrollback.
- **A read-only image.** The image's own files are read-only, so
  nothing a run does to the tools in it, lilcaddie among them, is there for
  the rest of the run. It writes to the repository, its volumes and a
  temporary directory held in memory (1 GB, counted against the memory
  limit). `--writable-root` leaves the image writable, for a run that
  installs something system-wide.
- **A network of its own.** The container is on a Docker network lilcaddie
  makes, `lilcaddie-sandbox`, set up so that one container does not reach another: not
  whatever else you run in Docker, and not another sandbox. On that
  network (`--network bridge`, the default) it still reaches the internet,
  services on this machine and your local network. `--network none` cuts
  it off entirely.
- **Or a list of hosts.** `--network allow` puts the container on a Docker
  network with no route to anywhere, made for the run, and starts a second
  container beside it that runs lilcaddie's proxy and is the one way out.
  The proxy passes on HTTPS to the hosts on its list and nothing else: the
  hosts each harness calls its model at and logs in to
  (`SANDBOX_EGRESS_HOSTS` in `packages/harness/src/sandbox.ts`), and those
  you add with `--allow-host registry.npmjs.org` (`.example.com` for every
  host under one). No package registry and no code host is on it unless
  you add one. A listed name that leads to an address on this machine or
  your local network is refused too. It is not the default, because only
  Claude Code has been run through it: it honours the proxy variables it
  is given, and whether the other harnesses do is not established.
- **lilcaddie,** as `lilcaddie` and `lilcaddie-mcp` on the PATH. Your
  repository's `.mcp.json` names a path on your machine, which the
  container does not have, so point the harness at `/opt/lilcaddie/mcp.json`
  as above. That flag is Claude Code's; the others take a server their own
  way.

Inside it, the human-only commands are refused, as they are for any agent.
A run on a copy keeps its record in the sandbox's own volume, where
`lilcaddie status` on your machine does not look. So when such a run ends,
lilcaddie asks that record and tells you if a run there has stopped for you,
is paused, or has decisions waiting, and how to answer: `lilcaddie sandbox
on`, then `lilcaddie status` and `lilcaddie approve` (a record already in the
sandbox is kept, not written over), and `lilcaddie sandbox off` to go back.
With
`--in-place` and its default `--state bind` the sandbox uses the
repository's store, and every lilcaddie command on the host is refused
(`E_SANDBOX_OWNED`) until it exits: SQLite's locks do not hold across the
container boundary. What the agent did is then in your record, and you
approve from your own terminal. `--state volume` keeps the record in the
sandbox's volume instead, as above.

What is kept from the agent in it. On a copy, your own repository is not mounted. With `--in-place`:

- **The files your machine runs afterwards.** `sandbox run --in-place`
  mounts them read-only, over the repository: lilcaddie's loop definitions, custom gates,
  artifact templates, skills, commands, policy, routes, approvers, known
  checkouts and what may be sent to a Clubhouse server, and where
  (`.lilcaddie/`); each harness's own folder, whole (`.claude`, `.codex`,
  `.gemini`, `.opencode`, `.cursor`), with `.vscode`, `.husky`, `.mcp.json`,
  `opencode.json` and what Copilot CLI reads under `.github` (`hooks`,
  `copilot`, `skills`, `agents`, `instructions`, `mcp.json`,
  `copilot-instructions.md`); the files every later session reads as its
  instructions (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`); `.gitattributes`
  and `.gitmodules`; and git's configuration and hooks, which can name a
  program git runs for any command. A write to one is refused by the
  kernel, and the agent's own work, commits included, goes on as before.
  A harness that keeps something of its own in its folder in the
  repository cannot write it there during such a run.
  `--writable-definitions` leaves them all writable, for a run whose work
  is to edit a loop or one of those files.
- **What was created is named.** A file of that kind that did not exist
  cannot be mounted, so the agent can create one. When the run ends,
  `sandbox run` lists every such file that was created or changed, says to
  read it before you run anything here, and exits non-zero. Open them in an
  editor: do not use `git status` or `git diff` to look, because a changed
  `.git/config` or hook is run by git itself.
- **A replaced folder is named too.** `.git` and `.lilcaddie` have to stay
  writable, for git's objects and lilcaddie's record, so a file mounted
  read-only inside one can be got round by renaming the folder and making
  another. No mount prevents that. lilcaddie notes which folder was there
  when the run began and reports one that was replaced, whatever the new
  one holds. This is found out afterwards, not stopped.
- **A repository inside this one is named.** git runs what the configuration
  of a repository kept inside yours names, when it is asked how yours stands.
  When the run ends, `sandbox run` names each one that was made, or whose
  configuration, hooks or attributes changed, a submodule's and another
  checkout's under `.git` included. It does not look inside `node_modules`,
  except where git's index leads there. Where `.git` is a file, as in a linked
  worktree, it is mounted read-only, and one that was made or changed is named.
- **A copy is the measure against it,** which is why a copy is what a run gets
  unless you ask for `--in-place`.

About the image, either way:

- **What goes into it is chosen.** Each harness is installed at a version
  lilcaddie names, the newest that was a week old when it was chosen, with
  its dependencies as the registry stood that day, on a base image named
  by its digest. Debian's own packages come from Debian's dated
  archive, `snapshot.debian.org`, as it stood at an instant lilcaddie names
  (`SANDBOX_DEBIAN_AT`), checked against Debian's keys as always: `git`
  and `ca-certificates` are installed from it, and what the base image
  already holds is upgraded to it, since a base image is not rebuilt each
  time Debian fixes a package. That instant is later than the registry's,
  on purpose: the week's wait is for a registry anyone can publish to, and
  would only keep Debian's security fixes out. npm itself is replaced by a
  version lilcaddie names, because the one a Node image comes with goes on
  being found vulnerable. Claude Code's own
  updater is switched off.
- **Install scripts do not run as root.** npm installs the harnesses, and
  the one module lilcaddie loads, as the image's unprivileged user; what was
  installed is then made root's, so the user a container runs as cannot
  rewrite the tools it was given.
- **The image that runs is the image that was built.** `sandbox build`
  records what Docker calls the image itself (its `sha256` identity) in
  your own lilcaddie directory. Every sandbox is started from that identity,
  and refused if the name `lilcaddie-sandbox:local` is found to lead to
  another image: a tag is a label anything able to run `docker tag` can
  move. An image you made yourself and pass with `--image` is run as
  whatever its name leads to.
- **It can be scanned.** `lilcaddie sandbox scan` runs Trivy over the image
  and exits non-zero when a package in it has a known vulnerability of
  high or critical severity with a fix waiting. lilcaddie does not install
  Trivy and does not scan on its own: a build tells you it has not been
  scanned.

lilcaddie's own calls to git ignore a repository's `core.fsmonitor`, its
hooks, the filter drivers its own configuration defines (Git LFS's standard
one is left alone) and any `textconv`, and do not look inside a submodule for
edits, in the sandbox or out of it, so asking
how the working tree stands does not run a program the repository names. Which
filters there are is asked of git itself, with the files that the configuration
includes. Where git cannot say, or a filter has a name that no option can switch
off, git is not asked how the tree stands. These calls fetch nothing either: in
a partial clone git would otherwise start the program that its configuration
names for reaching the remote. A git older than 2.45 does not know the setting
that stops this, and is kept to no protocol at all instead.
git is not started at all in a folder that is itself laid out as a git
repository (`HEAD` in it, with `refs` and `objects` or with a `commondir`, and
no `.git`), nor in
a folder below it: such files can come with a clone, and git would obey the
`config` among them. For lilcaddie such a folder is not in git.
lilcaddie asks git only a few things that read (`ls-files`, `diff`,
`rev-parse`, `worktree list`), and the runner that answers for a sandboxed
lilcaddie refuses anything else. The one thing it has git do that writes is
make a worktree for `lilcaddie work start`: on your machine, at your command,
never through the runner, and with the repository's hooks switched off. The keys a harness reads are passed only to a
container that runs a harness: lilcaddie's own containers get none.

What it does not do:

- **It does not make the agent's own work safe to run.** A gate's command
  such as `npm test` runs the tests and scripts the agent wrote, and for a
  repository that keeps its record in the sandbox lilcaddie runs that
  command on your machine. Read the work (`git diff`) as you would anyone's.
- **lilcaddie's own containers mount the repository itself, read-only.** The
  helper that answers hooks and runs what an agent asks, the MCP server
  (`sandbox mcp`) and the viewer see your repository, not a copy, because
  they serve a harness that is working in it on your machine. It is read-only to them, but for the folders lilcaddie's artifacts are written to (a
  report under `.lilcaddie/reports`, say); `sandbox mcp
--writable-repository` mounts it whole. A command you type yourself
  (`lilcaddie setup`, `lilcaddie sync`) runs in a container of its own that
  can write the repository, since writing it is what you asked for.
- **git runs more than lilcaddie switches off.** A filter named in
  `.gitattributes` still runs when you run git yourself, if the
  configuration defines one. The configuration is what the sandbox keeps
  the agent from writing.
- **A clone of lilcaddie itself** gives the agent the program too.
- **The network is open unless you ask for the list,** because no harness
  has been run through the proxy yet. On the default network, what is in
  the copy, and any key you pass in, can be sent anywhere.
  `--network allow` is the list; `--network none` is nothing at all.

#### What the sandbox takes on your disk

The sandbox grows in places lilcaddie does not empty by itself. One command
shows them, largest first, and changes nothing:

```sh
lilcaddie sandbox usage
```

| What                              | Grows by                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker's build cache              | About 2 GB for each `sandbox build` that changes a layer. It is by far the largest, and it is not the sandbox's alone: every image built on the machine is in it |
| The image                         | Replaced by each build; an earlier one stays while a container still uses it                                                                                     |
| Run containers, proxies, networks | Removed when a run ends. A run whose `lilcaddie` was closed or killed first leaves all three, still running                                                      |
| Copies, in `~/.lilcaddie/copies`  | A run's copy of the repository is removed when its work is back as a branch. It is kept when that failed, and when the run did not end                           |
| The login and record volumes      | Small. One record volume for each repository that ever kept its record in the sandbox                                                                            |
| Kept logs                         | The newest twenty to a repository                                                                                                                                |

`lilcaddie doctor` adds a line when copies are kept. To remove what old runs
left, in your own terminal:

```sh
lilcaddie sandbox clear                    # lists what would go and how much that frees; removes nothing
lilcaddie sandbox clear --remove           # removes what was listed
```

- **Old means older than a day,** or `--older-than <hours>`. Run containers
  that old go with their proxies and networks, running or not: a run you
  left going for more than that is ended, so read the list.
- **`--copies` adds the kept copies.** A kept copy may hold work that never
  came back as a branch; look in it first. One whose repository still has a
  run is left.
- **`--build-cache` adds Docker's build cache** last used before then
  (`docker builder prune`). The next build of any image is slower.
- **`--state-of <repository>` adds that repository's record volume,** and
  with it the runs, evidence and memory kept there, for good. It is refused
  while a container uses the volume.
- **Never removed:** the login in `lilcaddie-sandbox-home`, any record not
  named, the images, helper containers (`sandbox stop` ends one), kept logs
  and `sandbox/…` branches.
- It is for a person: with nobody at a terminal it lists nothing and removes
  nothing. Docker Desktop's own disk file does not shrink by itself when
  space is freed inside it.

### Driving a run with nobody there

`lilcaddie run` is the driver. It is yours to start, not an agent's, and it
works only in the sandbox: there is no way to drive a harness on your
machine itself.

```sh
lilcaddie sandbox run -- claude      # once: log in with /login; the sandbox's home remembers
lilcaddie run --loop change --goal "Fix the flaky retry test" --network allow
```

It makes the copy `lilcaddie sandbox run` makes and starts the harness there
in its own ask-nothing mode (for Claude Code,
`--dangerously-skip-permissions`), with one fixed instruction: read
`lilcaddie status`, do the current phase, ask nothing, stop. That is one
round. When the harness stops, lilcaddie judges the phase's gates itself, in
the container; a phase that passes is left whether or not the agent asked.
Then the harness is started again and finds the next phase.

It ends when:

- **the run completes;**
- **the run stops for you:** a phase that keeps failing escalates under the
  policy as it would with you there, and a driven round can approve
  nothing, so it waits;
- **the rounds are spent** (10 unless `--rounds` says, 50 at most; one round
  has an hour unless `--round-timeout-ms` says less);
- **a round ends with an error or runs out of time.** What it left is then
  not judged, so a harness that is not logged in, or has reached its usage
  limit, does not spend the run's attempts.

The work comes back as a branch, to read before you take it. The run is in
the sandbox's record for this repository, not in the repository's own: to
see it with `lilcaddie status` and `lilcaddie brief` from here, keep the record
there with `lilcaddie sandbox on`. Without `--loop`, the run active in that
record is driven further.

`--harness` names another harness (`codex`, `gemini`, `opencode`), which
must be in the image (`lilcaddie sandbox build --harness <name>`). What
follows `--` is a command of your own to start instead of one.

**More than one harness.** Give `--harness` more than once, in the order
you prefer them, each with a role after a colon where a phase is for one:

```sh
lilcaddie run --loop feature --goal "Export orders as CSV" \
  --harness claude --harness codex:reviewer
```

A round goes to the first harness that may do the phase the run is in: one
the phase is `by`, and not the one that passed a phase it is to be done
`apartFrom` ([More than one agent on a run](#more-than-one-agent-on-a-run)).
Each works under its own name, and lilcaddie judges on its behalf, so the
loop's rules about who does what hold with nobody there. A harness whose
round ends with an error or runs out of time is not started again in that
driving, and the work is handed to the next: that is what happens when one
subscription reaches its limit and another is there. What the failed round
left is not judged. When no harness named may do the phase, the driving
ends and says so.

**Over the Agent Client Protocol.** `--via acp` starts each harness as an
[Agent Client Protocol](https://agentclientprotocol.com) agent in place of
its own headless command line: one way to start all four, and a turn that
ends with a stated reason. Claude Code and Codex are reached through the
protocol project's own adapter programs, which go into the image with
`lilcaddie sandbox build --harness <name> --acp`; Gemini CLI and OpenCode
speak it themselves. Every permission the agent asks for is given, which is
the same "ask nothing" as the command lines and the reason this too is for
the sandbox only.

**Know before you rely on it.** The rounds, the judging and the branch were
run in a real container with Claude Code, through two small loops in a
throwaway repository on Windows (2026-11-30). No other harness has been
driven: their command lines are written from their documentation. Logging
a harness in inside the sandbox is yours to do, once. On the default
network a driven agent can send what is in the copy anywhere;
`--network allow` is the list of hosts its harness needs. Handing a run from
one harness to the next, and a phase to the harness it is for, are tested
with stand-ins for the harnesses: no two real ones have shared a driven
run. Over the Agent Client Protocol, lilcaddie has started Claude Code's
adapter in a real image as far as a session and a refused prompt (it was
not logged in there, 2026-11-30): no harness has done a turn over it, and
the other three programs are from their documentation.

## Command reference

| Command                                                                                                                                                                                                                           | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lilcaddie init`                                                                                                                                                                                                                  | Creates `.lilcaddie/` with an example loop and the `quick`, `feature` and `onboard` flows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie status`                                                                                                                                                                                                                | Cursor, run, phase, gates and what is waiting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie loops`                                                                                                                                                                                                                 | Lists the loops and their phases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie validate`                                                                                                                                                                                                              | Checks every definition and gives each problem the line it is on, with the name that was probably meant; changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie doctor`                                                                                                                                                                                                                | Checks the repository is set up to work: definitions, the record, each harness's MCP entry and hooks, with any hook an older version left out or gave too few tools, and the programs the gates run. Says what to do about each thing it finds; changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie doctor --away`                                                                                                                                                                                                         | The same, and what working from a phone rests on: whether `notify.json` can be used and where its notices go, whether the viewer's key is kept, a heartbeat, whether a usage limit has been read, and how a run that waits for approval can be answered from where you are                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie demo [--keep]`                                                                                                                                                                                                         | Runs one small loop in a temporary folder and prints each step. Sets nothing up and touches nothing here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie ask "<question>" [--more]`                                                                                                                                                                                             | Answers a question about using lilcaddie from this guide: the section that fits, cut to the rows of a table that fit, and the commands that go with it. A search, not a model: the same question gets the same answer, with no network. In a harness, `/lilcaddie-help <question>` has the agent run it and answer from what it prints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie flow list`                                                                                                                                                                                                             | Lists the flows lilcaddie ships                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie flow install <name\|folder> [--set k=v] [--no-scanners] [--force]`                                                                                                                                                     | Installs a flow; names any tool it needs that is missing. `--no-scanners` clears the scanner commands. `--force` needs a terminal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie flow new <name>`                                                                                                                                                                                                       | Starts a flow of your own                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie schema <kind>` / `--write`                                                                                                                                                                                             | Prints a JSON Schema, or writes them all for editors                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie rehearse <loop> [--phase <phase-id>]`                                                                                                                                                                                  | Judges one phase's gates on the working tree as a run would now, without a run. Runs the phase's commands for real; records no run, gate result or evidence. Exit `2` if a gate fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie gate test <gate> [<case>]`                                                                                                                                                                                             | Tries a custom gate on its cases in `.lilcaddie/gate-tests/<gate>/`, without a run. Records no result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie sync [--check] [--force] [--harness]`                                                                                                                                                                                  | Writes skills and commands out for each harness; keeps its block in a context file up to date                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie install [--harness] [--no-hooks] [--add-to-path] [--force] [--dry-run]`                                                                                                                                                | Installs lilcaddie for you, in every repository: launchers, its own commands and skill, and the MCP entry and hooks in each harness's own settings. `--add-to-path` puts the launchers' folder on your own `PATH`. `--project` installs into this repository instead                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie uninstall [--harness]`                                                                                                                                                                                                 | Takes out what `install` put in your home directory, the `PATH` entry `--add-to-path` added included, and leaves anything you changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie setup [--project] [--harness] [--no-hooks] [--no-context-files] [--dry-run]`                                                                                                                                           | Sets a repository up for the harnesses in use. Connects them in your own settings, or with `--project` in the repository's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie update [--harness] [--no-context-files]`                                                                                                                                                                               | After upgrading lilcaddie, refreshes what it wrote here and in your own settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie index [--full]`                                                                                                                                                                                                        | Builds or refreshes the code map of the source tree                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie context`                                                                                                                                                                                                               | Shows what lilcaddie knows about the application                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie view [--port] [--no-open] [--add <repo>] [--forget <repo>]`                                                                                                                                                            | Opens a live page of the work in progress: across the repositories on your list (`--add` puts one on it), checkout by checkout, and run by run. Started by you at a terminal, its buttons approve, reject, end a run, agree to definitions, stop sandbox containers and clear what the sandbox left in Docker; `--read-only`, `--keep-key`, `--host`, `--listen`, the sandbox or a start with no terminal leaves them off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie hub`, `hub status`, `hub send <to> <text>`, `hub listen`                                                                                                                                                               | Runs the hub that carries agents' messages; says whether it is running; sends a message; prints messages as they are sent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie a2a --caller <name>... [--port]`                                                                                                                                                                                       | Serves the project's agents over the Agent2Agent protocol on this machine, until stopped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie map search\|file\|refs\|affected`                                                                                                                                                                                      | Asks the code map where things are and what depends (`--limit`; `--kind` on search, `--depth` on affected)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie map part [<part>]`                                                                                                                                                                                                     | Shows the architecture of a part, or of the application: its parts, connections, explanation, advice and rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie map check`                                                                                                                                                                                                             | Checks the project's written rules with its own lint and typecheck commands, and records what they find. Runs nothing until you have run `lilcaddie trust`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie map propose explanation\|feature\|walkthrough\|reading`                                                                                                                                                                | Proposes text for the architecture map, which waits for a person (`--text`; `--file` for a feature, `--step` for a walkthrough, `--verdict` and `--at` for a reading)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie map proposals`                                                                                                                                                                                                         | Lists the proposals that wait, with the command that approves each                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie commands install [--check] [--force] [--no-sync]`                                                                                                                                                                      | Installs the commands `agents.toml` declares                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie start [<loop>] [--goal] [--ticket <key>] [--force] [--worktree <name>]`                                                                                                                                                | Starts a loop; with no loop named, `quick`, where the project has it. `--ticket <key>` records with the run's start the key of the ticket it is work on, such as `T-12`, and the status shows it under the goal; a key is `T-` and a whole number from 1 to 999999999 with no leading zero, and a text of any other form is refused and nothing is started. A linked checkout reads the ticket first ([how](#starting-a-run-on-a-ticket)). `--force` aborts a live run first, which only a person may do. `--worktree <name>` starts it in a checkout of its own instead, beside whatever is going here; only a person may make one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie route [--dry-run]`                                                                                                                                                                                                     | Lets the orchestrator choose the next loop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie check`                                                                                                                                                                                                                 | Evaluates the gates of a live run without moving it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie advance`                                                                                                                                                                                                               | Evaluates the gates and applies the policy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie pause` / `resume`                                                                                                                                                                                                      | Holds the active run; releasing it is **human only**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie abort [<run-id>] [--reason]`                                                                                                                                                                                           | **Human only.** Ends a live run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie work add <goal> [--loop] [--after <work-id>]`                                                                                                                                                                          | Files a piece of work in the queue. Filed by an agent, it is a proposal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `lilcaddie work list [--ready] [--all]`                                                                                                                                                                                           | The queue, oldest first: what is ready, what waits, who holds what. A piece taken in from a GitHub issue names it, as `from owner/name#number` in its line and as `source` and `external` in `--json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie work claim <work-id> [--by] [--minutes]` / `release`                                                                                                                                                                   | Takes ready work for a time; gives it back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie work done <work-id> [--run <run-id>]`                                                                                                                                                                                  | Marks it done: on a completed run of this record, or by a person                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie work accept <work-id>...` / `drop`                                                                                                                                                                                     | **Human only.** Accepts proposals, one or several; takes work off the queue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie work start <work-id> [--minutes]`                                                                                                                                                                                      | **Human only.** Claims ready work and makes a git worktree for it beside the repository, on branch `work/<work-id>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie checkout`                                                                                                                                                                                                              | Says which session holds this checkout, where the project lets one session at a time write (`checkout.oneWriter`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie checkout release [--note]`                                                                                                                                                                                             | **Human only.** Ends the claim a session has on this checkout, so that the next to write takes it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie files`                                                                                                                                                                                                                 | Lists the files agents have reserved in this checkout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie files reserve <glob>... [--minutes] [--note]`                                                                                                                                                                          | Reserves files, so that another agent's write to them is refused until the reservation runs out or is released                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie files release [<glob>...] [--of <agent>] [--note]`                                                                                                                                                                     | Ends reservations: the globs named, or all of them. An agent ends only its own; a person ends anyone's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie bundle export <run-id> [--out]` / `verify <file> [--require-signed] [--require-origin]` / `import <file>`                                                                                                              | Writes one run's record to a file, sealed with this checkout's key; checks one and says what that proved, `consistency` or `approvals`, and which checkout sealed it; records here that one that holds was shown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie bundle origin` / `lilcaddie bundle enroll <name> -- <key>`                                                                                                                                                             | Prints this checkout's id and public key, which `bundle export` seals with. **Human only:** `enroll` adds another checkout's key to `.lilcaddie/origins.json` under a name, so that a bundle it sealed is said to come from it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie bundle attach <run-id>`                                                                                                                                                                                                | **Human only.** Keeps a completed run's record in the repository's history under `refs/lilcaddie/runs/<run-id>`, naming its commits. Changes no branch, pushes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie bundle check <range> [--strict]`                                                                                                                                                                                       | For each commit in the range that claims a run: `verified`, `missing`, `invalid` or `unnamed`. Exit `2` on missing or invalid, and on unnamed with `--strict`. Changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie claim on [--command]` / `claim off`                                                                                                                                                                                    | **Human only.** Makes each commit made while a run is live name that run, through git's own `prepare-commit-msg` step; takes it out again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie claim add <message-file>`                                                                                                                                                                                              | What git's step runs for each commit: adds the line naming the live run, and always exits 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie clubhouse link <address> [--] <code>`                                                                                                                                                                                  | **Human only.** Links this checkout to your organisation's Clubhouse server, with the code its administrator made: one works once, within 15 minutes. Then `lilcaddie trust`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie clubhouse level <off\|results\|full>`                                                                                                                                                                                  | **Human only.** Chooses how much of a run's record may leave this machine, for everyone who works in this repository. `off` until chosen. Then `lilcaddie trust`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie clubhouse documents [<on\|off>]`                                                                                                                                                                                       | Whether the documents a run wrote are sent as text with its record, for everyone who works in this repository. With a word, **human only**: then `lilcaddie trust`. Off until chosen. Without one, says whether they are on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie clubhouse preview <run-id> [--documents]`                                                                                                                                                                              | Prints a run's record exactly as it would be sent at the level chosen. With `--documents`, lists instead the documents that would be sent with it, and those left out with why. Sends nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie clubhouse send [<run-id>]`                                                                                                                                                                                             | **Human only.** Sends the record of a run as it stands, and every record that waits; without a run id, only those that wait. Exit `2` where one was refused or still waits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie clubhouse sent [--limit <n>]`                                                                                                                                                                                          | Lists the records that were sent, were refused or wait, newest first, with the server's answers and how many of the run's documents it holds: the last 50, or as many as `--limit` says, up to 500                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie case replay <case-file\|run-id> [--rounds] [--timeout-ms] [--any-tree] -- <command>`                                                                                                                                   | **Human only.** Does a frozen case's work again with your command, judges its gates, and prints each gate's failures then and now. Changes the checkout it runs in; records nothing here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie tune apply <slug>`                                                                                                                                                                                                     | **Human only.** Puts the candidate of a tuning that won into `.lilcaddie/`, exactly as it was measured, where the record shows a completed tune run in which it won. Then `lilcaddie trust`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie case freeze <run-id>`                                                                                                                                                                                                  | Keeps a completed run as a case to measure a later change against                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie reset [--goal]`                                                                                                                                                                                                        | **Human only.** Begins a new epoch after `$done` or a halt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie approve [<run-id>\|<decision-id>] [--option <n> \| --choose <text>] [--note] [--by]`                                                                                                                                   | **Human only.** Approves a decision or a run. With no id it approves the run waiting in the folder you are in, and says which first: its id, loop, phase, folder and goal. For a run it then prints what the run rested on, as `residue` does, before the approval is recorded; where that cannot be read, it says why and records nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie residue [<run-id>]`                                                                                                                                                                                                    | Prints what a run rested on: its waivers, break-glasses, repins and accepted changes, each gate that last passed on any basis but `files`, `observed` or `approval`, and each gate that was not enforced. Approves nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie device add <name> [--host <name>]... [--port <n>]`                                                                                                                                                                     | **Human only.** Serves a page on which a phone or a security key makes a passkey. Nothing is enrolled until `device confirm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie device add <name> --site`                                                                                                                                                                                              | **Human only.** Prints the address of the page on the project's website on which the phone makes a passkey. Only a phone enrolled this way can answer from the chat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie device add <name> --code <code>`                                                                                                                                                                                       | **Human only.** Takes the code that page gave, and prints the passkey's fingerprint to compare with the phone's. Nothing is enrolled until `device confirm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie device confirm <name> [--forget]`                                                                                                                                                                                      | **Human only.** Enrolls that passkey as an approver, once you have compared its fingerprint; `--forget` throws it away                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie device link [<decision-id>\|<run-id>] [--device <name>]`                                                                                                                                                               | Prints the address on which you answer from your phone: a held decision, or the run where none waits. An agent may run it, and it records nothing. `--device` names the phone where several are enrolled                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie device answer <code>`                                                                                                                                                                                                  | Records the answer you gave on your phone, from the code it shows. An agent may run it: without your phone's proof it records nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie device approve [<run-id>] [--device <name>] [--note] [--host <name>]... [--port <n>]`                                                                                                                                  | **Human only.** Serves a page on which an enrolled device approves a run. Only where the record is kept in the sandbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie device listen [--device <name>] [--hours <n>] [--host <name>]... [--port <n>]`                                                                                                                                         | **Human only.** Before you leave: keeps the page on which an enrolled device approves open for 8 hours (`--hours`, 24 at most). Each time the device opens it, it shows the run that waits then and signs that one run, up to 12. Only where the record is kept in the sandbox, and only for a run with no question waiting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie reject <decision-id> [--note] [--by]`                                                                                                                                                                                  | **Human only.** Rejects a pending decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie break-glass --reason <text> [<run-id>]`                                                                                                                                                                                | **Human only.** Allows a change to an invariant file: one run, limited time (`--path`, `--minutes`, `--by`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie repin [<run-id>] [--note] [--by]`                                                                                                                                                                                      | **Human only.** Accepts, for one run, a change to the policy, invariants or a custom gate, or to a meaning file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie waive <gate> --scope <finding\|file\|path\|everywhere> --reason <why> [--rule] [--file] [--line] [--path]`                                                                                                             | **Human only.** Records that findings of a gate may stand, in every run from now on, with the reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie waiver <confirm\|refuse\|revoke> <id>`                                                                                                                                                                                 | **Human only.** Settles a waiver: confirms one an agent recorded, refuses it, or revokes one in force                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie waivers`                                                                                                                                                                                                               | Lists the waivers, newest first: each one's state, gate, what it covers, who recorded it and why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie standards list` · `show <id>` · `markdown`                                                                                                                                                                             | The rule library: its packs, controls, patterns and capability tags; one of them in full, with what it cites; all of it as Markdown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie standards obligations [--run <id>] [--spec <file>]`                                                                                                                                                                    | What a specification owes, resolved and written to `.lilcaddie/state/standards/`, without recording anything                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie standards check [--run <id>] [--spec <file>]`                                                                                                                                                                          | Runs the checks of what it owes, as verification would. Exits 2 when one fails. `--json` for a script                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie standards concepts` · `example <framework>` · `adapter <language>` · `bindings`                                                                                                                                        | What a binding maps; an example binding; an adapter to copy; the project's bindings, tried on their samples                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie standards import-asvs <export.json>`                                                                                                                                                                                   | Checks the library against OWASP's full ASVS export and keeps it in `.lilcaddie/standards/catalogues/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie standards init --profile <…> [--sensitive <…>]…`                                                                                                                                                                       | **Human only.** Writes the risk profile, which sets the level and the signals, and approves it as written; an edited profile counts once a person approves it again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie standards approve <file> --reason <…>`                                                                                                                                                                                 | **Human only.** Approves the profile, a binding or a project pack exactly as it stands, by its hash; a binding’s hash covers the files its adapter runs. A binding must pass its trial first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie standards not-applicable <control\|capability:<tag>> --reason <…> [--run <id>]`                                                                                                                                        | **Human only.** Sets a rule, or a capability the backstop found, aside: everywhere, or for one run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie standards drop <control> --run <id> --reason <…>`                                                                                                                                                                      | **Human only.** Lets a run drop an obligation it resolved earlier                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie standards lower --level <1\|2> --reason <…>`                                                                                                                                                                           | **Human only.** Holds the project to a lower ASVS level than its risk calls for                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie standards revoke <id>` · `signoffs`                                                                                                                                                                                    | **Human only** to revoke. Ends a sign-off; lists them, in force and revoked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie design check [<file>]`                                                                                                                                                                                                 | Reads a site's theme, `DESIGN.md` at the root or the file you name, and says what is wrong with it. Exits 2 when something is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie design build`                                                                                                                                                                                                          | Writes the CSS of the theme, to the file and in the format `design` in `.lilcaddie/config.json` names. Writes nothing and exits 2 when the theme has a problem                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie evidence add <kind> <summary> [--data] [--method <separate\|author>]`                                                                                                                                                  | Records evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie observe --kind <kind> [--cwd] [--timeout-ms] -- <command>`                                                                                                                                                             | Runs a command and records what it did: evidence lilcaddie saw itself. Refused, with nothing recorded, where a file changed while the command ran                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie output set <key> <value>`                                                                                                                                                                                              | Sets an output                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie decide <question> ...`                                                                                                                                                                                                 | Records a decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie memory add <content>`                                                                                                                                                                                                  | Keeps a lesson (`--kind`, `--scope`, `--key`, `--tag`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie memory recall [<query>] [--scope] [--limit]`                                                                                                                                                                           | Searches memory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie memory list [--all] [--stale] [--limit]`                                                                                                                                                                               | Lists every memory later sessions are shown, newest first. `--all` adds those replaced or retired; `--stale` keeps those whose files have changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie memory retire <memory-id> --reason <text>`                                                                                                                                                                             | **Human only.** Stops a memory being shown. It stays in the record, with your reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie artifact render <name>`                                                                                                                                                                                                | Renders an artifact, for a run that has not ended                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie instructions issue`                                                                                                                                                                                                    | In a phase with a reviewer, writes the reviewer's instructions from the specification and the change alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `lilcaddie instructions show [--run <id>]`                                                                                                                                                                                        | Prints the reviewer's instructions last issued in a run, exactly as written                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie artifact verify`                                                                                                                                                                                                       | Checks every artifact is unedited and reproducible                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie ledger query`                                                                                                                                                                                                          | Reads the history (`--kind`, `--run`, `--text`, `--after`, `--limit`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie ledger verify [--expect-head <h>]`                                                                                                                                                                                     | Checks the ledger has not been altered, and still holds a head hash you kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie conformance`                                                                                                                                                                                                           | Checks the record backs what it claims: eleven numbered checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie ci --loop <loop> --base <ref> [--trust-base] [--summary <file>] [--status]`                                                                                                                                            | For a CI job: judges the checkout by a loop's repository-only gates, if its definitions are exactly those of `<ref>`. Records nothing. `--status` sets the commit status `lilcaddie/gates` on the checkout's commit, through `gh`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie pr evidence [--run <run-id>] [--post]`                                                                                                                                                                                 | Prints a run's gate evidence as Markdown: the judged commit, each gate's last result, the waivers used, who approved, the phases not passed, the ledger's head. `--post` makes it lilcaddie's one comment on the branch's open pull request, through `gh`, and records that. Nothing is sent without `--post`; an agent's process is refused                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie land (<branch>... \| --from-queue) --onto <base> --loop <loop> [--prepare <command>]`                                                                                                                                  | Human only. Combines finished branches on a base in a scratch worktree, judges the combination with a loop's repository-only gates, finds which branch breaks it, and leaves a branch `landing/<time>` of those that pass together. Moves no branch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie key init [--no-passphrase]` / `enroll`                                                                                                                                                                                 | **Human only.** Your signing key: create it, enroll it in this repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie key protect`                                                                                                                                                                                                           | **Human only.** Give your signing key a passphrase, or change it. Needs a terminal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie trust`                                                                                                                                                                                                                 | **Human only.** Lists what this repository's loops, its gates and `lilcaddie map check` would run, and records that you agree to run them; then writes its skills and commands out for the harnesses `agents.toml` names. Asked again when what the repository defines changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie key show`                                                                                                                                                                                                              | Prints your public signing key                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie activity [--errors]`                                                                                                                                                                                                   | Every tool call and command, newest first (`--tool`, `--source`, `--run`, `--before`, `--limit`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie activity summary [--run]`                                                                                                                                                                                              | Calls and errors per tool and command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie guard [--hours <n>]`                                                                                                                                                                                                   | Says whether the guard on an agent's actions refuses or only records (`guard.mode`), and lists what it would have refused in monitor mode                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie brief`                                                                                                                                                                                                                 | What needs you, what is running and what ended since the last brief, in a few lines. Says when hooks are missing or sessions share a checkout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie away [--host <name>]... [--port <n>] [--no-view]`                                                                                                                                                                      | The one command to run before you leave the machine: says what `doctor --away` says, starts the viewer under the names your phone reaches it by with a key that stays the same, and keeps watch until stopped, sending `stalled` and `limit` notices and asking for your heartbeat address. Changes nothing in the repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie notify test`                                                                                                                                                                                                           | Sends one notice that says only that it is a test, whatever kinds `notify.json` asks for and whatever the hour, and says whether the address took it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie report [--hours <n>] [--out <file.md>] [--json]`                                                                                                                                                                       | What happened here over the last day (or `--hours`): what is worth a look, the runs, the checks that failed, those judged in five runs or more that never did (ask for up to `--hours 672`), who worked and what it used, what was refused. One page, for a chat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie usage [--run <run-id>]`                                                                                                                                                                                                | Tokens used, by run and by phase, from what the hooks recorded. Read from Claude Code transcripts only; a guide to cost, not evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie tune report`                                                                                                                                                                                                           | How phases came out, beside the instructions and memories an agent was shown; the lessons lilcaddie drafted from checks that failed repeatedly and then passed, for you to keep (`lilcaddie approve <decision-id>`) or turn down; and what the counts put forward for a skill or a gate                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `lilcaddie tune replay <case-file\|run-id> [--candidate <folder>] [--include <path>]... [--rounds] [--timeout-ms] [--json] (--command-file <file> \| -- <command>)`                                                               | Does a frozen case's work again on a throwaway copy of the repository, from the commit the case began at and under the definitions as they are now, with a candidate's one reworded file over them. Starts your command in the copy round after round and judges the gates itself; `--command-file` names a file holding the command on one line, which keeps its quoting. Changes nothing here. The `tune` flow's gates run it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie hook <harness> <event>`                                                                                                                                                                                                | Called by a harness, payload on stdin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie hooks config <harness> [--project] [--command]`                                                                                                                                                                        | Prints hook settings for a harness: your own, or the repository's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie hooks install <harness> [--project] [--command] [--all]`                                                                                                                                                               | **Human only.** Merges the hooks into its settings: your own, or the repository's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie hooks uninstall <harness> [--project]`                                                                                                                                                                                 | **Human only.** Removes them again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie statusline`                                                                                                                                                                                                            | Called by a harness, Claude Code, as its status line: keeps how much of the subscription's limits is used, for the dashboard, and prints it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie statusline install [--project] [--command]`                                                                                                                                                                            | **Human only.** Makes `lilcaddie statusline` Claude Code's status line, in your own settings or this repository's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie harness try <harness> [--keep] [--json] [-- <command>]`                                                                                                                                                                | **Human only.** Starts one real session of a harness in a throwaway repository and reports, check by check, which of lilcaddie's hooks and tools it honoured. Uses your own subscription or key                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie mcp config <harness> [--project] [--command] [--arg]`                                                                                                                                                                  | Prints the MCP server entry for a harness: your own, or the repository's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie sandbox build [--harness <h>]... [--acp]`                                                                                                                                                                              | Builds the sandbox image. `--acp` adds what `run --via acp` starts for Claude Code and Codex. `--print` shows the Dockerfile and builds nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lilcaddie run [--harness <name>[:<role>]]... [--via <cli\|acp>] [--loop <name> [--goal <text>]] [--rounds <n>] [--round-timeout-ms <n>] [--waits <n> [--wait-minutes <n>]] [--retries <n>] [--stall-minutes <n>] [-- <command>]` | **Human only.** Drives a run with nobody there: in the sandbox, on a copy of this repository, a harness is started round after round and lilcaddie judges the run's gates after each. `--waits` has it wait (30 minutes unless told) and start every harness again once each has ended a round with an error, as when a usage limit starts again; the wait must be shorter than `--idle`. `--retries` (0 unless told, 10 at most) starts the same harness again after a round that ended with an error, ran out of time or went quiet, waiting 10 seconds, then 20, then 40, up to 300 between tries; a harness that could not be started at all is never tried again, and every retry is a round. `--stall-minutes` stops a round once nothing has been recorded for that long (off unless told; it must be shorter than a round's time): a harness that records nothing, having neither hooks nor lilcaddie's commands in use, looks quiet while it works, so leave it off for one you have not watched. Each round ends as `worked`, `not-started`, `error`, `timed-out` or `stalled`, and the driving's last lines name each that did not work. Takes `sandbox run`'s options for the copy, the network and the limits; the work comes back as a branch |
| `lilcaddie drive …`                                                                                                                                                                                                               | What `lilcaddie run` starts in the sandbox: the rounds themselves. It refuses to run anywhere else, so you do not type it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie run --from-queue [--pieces <n>] [--at-once <n>] [--loop <name>]`                                                                                                                                                       | **Human only.** Drives accepted work from the queue instead of one run: oldest first, each piece on a copy and a branch of its own (`sandbox/<work id>`), 3 pieces unless told and 12 at most. A piece whose run completes is marked done, and one that comes back as a bundle only if an enrolled person signed something in it; any other is given back to the queue with a note. `--loop` is the loop for a piece that names none. Nothing is accepted and nothing is merged. `--at-once` drives that many at the same time, 4 at most, each in a container and on a record of its own; a piece is then marked done on the bundle its run brought back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie run --own-record --loop <name> --goal <text>`                                                                                                                                                                          | **Human only.** Drives the run on a new, empty record of its own, not the repository's in the sandbox, so that another run of this repository can go beside it. Its record comes back as a bundle. One that stops for you is kept: `lilcaddie sandbox kept` lists it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie sandbox kept`                                                                                                                                                                                                          | Lists the runs of this repository that stopped on a record of their own and have not ended: the run, where it stood when last seen, and the branch its work is on. Changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie approve --kept <run-id>`                                                                                                                                                                                               | Approves a run that stopped on a record of its own; `status`, `brief`, `reject`, `resume`, `repin` and `abort` take `--kept` too. Each runs in a container that has that record, a copy of the branch the run's work is on, no network, and for an answer your key. An approval is of that branch at the commit it is at. `status` and `brief` read; the rest are **human only**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie run --kept <run-id>`                                                                                                                                                                                                   | **Human only.** Drives such a run on once it is active again: on a copy of its branch, with the record it stopped on. Its work comes back on the same branch. When it ends its record is removed, and a piece of work it was taken for is marked done on its bundle if an enrolled person signed something in it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie sandbox run [--network allow] [--idle <minutes>] [--own-record] -- <command>`                                                                                                                                          | Runs a command in the sandbox, on a copy of this repository and with nothing else of yours; its commits come back as a new branch. `--in-place` mounts the repository itself. `--own-record` gives the run a new, empty record of its own, so that another run of this repository can go beside it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie sandbox scan [--image <name>]`                                                                                                                                                                                         | Looks in the sandbox image for packages with known vulnerabilities, with Trivy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lilcaddie sandbox mcp`                                                                                                                                                                                                           | Called by a harness: serves the MCP tools from the sandbox, where the record is kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie sandbox adopt`, `sandbox serve`, `sandbox proxy --allow <host>...`                                                                                                                                                     | Run inside the sandbox by lilcaddie itself: copying the record in for `sandbox on`, the helper's hook server, and the proxy that is a run's one way out. Not for a person to run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie sandbox on` / `off`                                                                                                                                                                                                    | Keeps this repository's record in the sandbox, so commands and hooks here run there too; or stops                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `lilcaddie sandbox stop`                                                                                                                                                                                                          | Stops this repository's helper container; the next command or hook starts it again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `lilcaddie sandbox usage`                                                                                                                                                                                                         | Shows what the sandbox takes on this machine's disk, largest first. Changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie sandbox clear [--older-than <hours>] [--copies] [--build-cache] [--kept] [--state-of <repository>] [--remove]`                                                                                                         | **Human only.** Lists what old runs left behind and what removing it frees; removes it only with `--remove`. Never the login, an image, or a record that is not named; the record a run waits on for you only with `--kept`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie setup --sandbox`                                                                                                                                                                                                       | Sets a repository up with its record, and lilcaddie's MCP server, in the sandbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie mcp config <harness> --sandbox`                                                                                                                                                                                        | Prints the MCP entry that runs the server in the sandbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `lilcaddie --version`                                                                                                                                                                                                             | Prints the version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

`lilcaddie <command> --help` shows a command's usage. Exit codes: `0` ok, `1`
error, `2` "not yet" (gates or a verification failing).

A word a command does not take is refused, and nothing is done: `lilcaddie
start bugfix "Login fails"` is an error, not a run started without its goal
(the goal goes after `--goal`), and `lilcaddie hub stauts` does not start
the hub. A command marked **Human only** is refused where nobody is at a
terminal. Those that settle a run or what a repository may run (`trust`,
`approve`, `reject`, `abort`, `resume`, `reset`, `start --force`,
`flow install --force`) are refused inside an agent's process too, whatever
the terminal.

### Answers a script can read

`status`, `loops`, `validate`, `check`, `advance`, `doctor`, `conformance`,
`ledger query`, `ledger verify`, `activity`, `activity summary`, `usage`,
`memory list`, `gate test`, `rehearse`, `ci`, `pr evidence`, `brief`, `report`,
`guard`, `waivers`, `standards list`, `standards obligations`, `standards check`, `design check`, `design build`,
`bundle check`, `bundle verify`, `bundle import`, `case replay`, `tune replay`,
`land`, `sandbox kept`, `harness try` and the `work` commands take `--json`. The command then prints one JSON document on standard output and
nothing else there; the exit code is the same as without it.

```sh
lilcaddie check --json
```

```json
{
  "schema": "lilcaddie.check/1",
  "pass": false,
  "gates": [
    {
      "gate": "evidence:done",
      "pass": false,
      "evaluated": true,
      "enforced": true,
      "blocks": true,
      "message": "Found 0 \"done\" evidence record(s) in this phase; 1 required.",
      "type": "evidence"
    }
  ]
}
```

- **`schema` says what the document is and its version.** The number goes up
  when a field is removed or changes meaning; a new field does not change it.
- **A failure is a document too:** `lilcaddie.error/1`, with the error's code
  and message, beside the usual lines on standard error.
- **What a session wrote is marked.** A goal, a memory, a decision and an
  output's value are never bare strings beside lilcaddie's own words: each is
  `{"untrusted": true, "text": "…"}`, and the ledger and activity documents
  are marked as a whole. A script that feeds this to a model should keep
  that text apart from its instructions, as lilcaddie's own status does.
- **Nothing else changes.** A command only a person may run is
  refused without a terminal as before, with `--json` or without.

### Environment variables

| Variable                   | Effect                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LILCADDIE_ROOT`           | Use this directory as the project, instead of searching upward                                                                                      |
| `LILCADDIE_DB`             | Use this file as the store                                                                                                                          |
| `LILCADDIE_JOURNAL`        | `wal` to opt in to WAL journaling; the default is `delete`                                                                                          |
| `LILCADDIE_KEYS`           | Keep your signing key in this directory instead of `~/.lilcaddie/keys`                                                                              |
| `LILCADDIE_HOME`           | Keep your own lilcaddie files (keys, the sandbox image you chose for each repository, and what `lilcaddie install` writes) here, not `~/.lilcaddie` |
| `LILCADDIE_USER_HOME`      | Use this directory as your home: where `lilcaddie install` finds each harness's own settings                                                        |
| `LILCADDIE_APPLICATIONS`   | Keep your list of applications (the repositories `lilcaddie view` shows together) in this file instead of `~/.lilcaddie/applications.json`          |
| `LILCADDIE_AGENT`          | The agent name a session sends and listens as, e.g. `claude:reviewer`, instead of its harness's name                                                |
| `NO_COLOR` / `FORCE_COLOR` | Turn the colour of the command line off, or on where it would be off. `TERM=dumb` and `--no-color` on any command also turn it off                  |
| `LILCADDIE_SANDBOX`        | Set to `1` inside the sandbox image. Setting it yourself makes nothing a sandbox: lilcaddie also looks for a file only the image has                |

## Extending lilcaddie

Most of what you will want to change is data in `.lilcaddie/`, and needs no
code:

| To                                         | Do                                                     |
| ------------------------------------------ | ------------------------------------------------------ |
| Add a workflow                             | Add `.lilcaddie/loops/<name>.json`                     |
| Change what "done" means for a step        | Edit that phase's `gates`                              |
| Change how forgiving a step is             | `onFail` on the phase, or `policy` in `config.json`    |
| Chain workflows together                   | Add routes to `.lilcaddie/orchestrator.json`           |
| Produce a report or an ADR                 | Add an artifact template and name it in a phase        |
| Fail a phase when its tests were rewritten | `protect` those paths in the phase                     |
| Keep a step to the files it is about       | `allow` those paths in the phase                       |
| Keep every run away from a file            | `invariants.protect` in `config.json`                  |
| Require proof a command really passed      | An `evidence` gate with `"observed": true`             |
| Try a gate before it can block             | `"mode": "observe"` on the gate                        |
| Require sign-off                           | Add an `approval` gate                                 |
| Check something no built-in gate does      | Add `.lilcaddie/gates/<name>.mjs`                      |
| Give every harness a skill or command      | Add it under `.lilcaddie/skills` or `commands`; `sync` |

Changes take effect on the next command or tool call; nothing needs
restarting. A run already in progress refuses to continue if its loop, the
policy, the invariants, the approvers, a custom gate it uses, a template it
renders or a meaning file it names changed underneath it; see
[A run is held to the rules it started under](#a-run-is-held-to-the-rules-it-started-under).

When data is not enough, the code is laid out so each kind of change has one
place, and each place has a README with the steps:

| To add                | Start at                                   |
| --------------------- | ------------------------------------------ |
| A gate type           | `packages/core/src/loop/README.md`         |
| A route condition     | `packages/core/src/orchestrator/README.md` |
| A template filter     | `packages/core/src/artifact/README.md`     |
| An engine operation   | `packages/core/src/engine/README.md`       |
| A CLI command         | `apps/cli/src/commands/README.md`          |
| An MCP tool           | `apps/mcp/README.md`                       |
| Support for a harness | `packages/harness/README.md`               |

### A gate on the pull request

Three shipped gates look outside the machine, at the pull request of the
branch being worked on: `pr-ready`, and the two the
[`pr-sync` flow](#seeing-a-pull-request-through) adds, `pr-synced` (the
base branch is merged in and no conflict is left) and `pr-threads` (every
open review thread is listed, and later answered). Put `pr-ready`
in a phase and that phase passes only when the pull request of the branch
being worked on is ready. Until then the agent is told what to look at, and
the run stays open:

```json
{
  "id": "pull-request",
  "instructions": "Push the branch and see its pull request through: fix what its checks and its reviewers report.",
  "gates": [
    {
      "type": "custom",
      "name": "pr-ready",
      "options": {
        "view": {
          "command": "gh pr view --json number,url,state,isDraft,mergeable,reviewDecision,headRefOid"
        },
        "checks": {"command": "gh pr checks --json name,bucket,link"},
        "waitMinutes": 10
      }
    }
  ]
}
```

It passes when the pull request is open with every check passed or skipped,
no reviewer asking for changes and no conflict with its base, or when it is
already merged. It fails, saying which, when a check failed or was
cancelled (it names up to ten, each with its address), when checks are
still running, when a reviewer asked for changes, when the branch conflicts
with its base, when the pull request was closed, and when the branch has
none. Every option but the name may be left out:

| Option                           | Does                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `view.command`, `checks.command` | The two commands it runs. The ones above are what it runs unless told; both only read. Writing them out lets `lilcaddie doctor` check that `gh` is installed                               |
| `waitMinutes`                    | While checks are still running and none has failed, ask again every 30 seconds for this long: 0 unless told, 30 at most. Without it, "still running" fails the phase and spends an attempt |
| `requireApproval`                | `true`: an approving review must have been given. Until one is, the gate says it could not judge and the run goes to you, since nothing in the code is wrong                               |
| `requireChecks`                  | `true`: a pull request with no checks at all fails                                                                                                                                         |
| `changesRequested`               | `"allow"`: a reviewer's standing request for changes does not fail the gate. For a phase that answers a review, since the request stays until the reviewer looks again                     |
| `allowDraft`                     | `false`: a draft fails                                                                                                                                                                     |

Where `gh` is not installed or not signed in, or answers something the gate
cannot read, the gate says it could not judge and the run goes to you: it
never calls work wrong because it could not look. It decides from what the
tool prints, not from its exit code.

What it does not do: it opens, merges and comments on nothing; it does not
read a review's text or a check's log into the run, it tells the agent how
to; no flow that ships has this phase, so you add it; and it has been run
against GitHub only. Another host's tool can stand in if it prints the same
fields.

### Custom gates

When no built-in gate fits, write one. A custom gate is a file,
`.lilcaddie/gates/<name>.mjs`, whose default export decides pass or fail:

`.lilcaddie/gates/coverage-above.mjs`:

```js
export default async (context, gate) => {
  const result = await context.exec('npm run coverage --silent');
  const percent = Number(/(\d+(\.\d+)?)%/.exec(result.output)?.[1]);
  const wanted = Number(gate.options.percent ?? 80);
  return {
    pass: percent >= wanted,
    message: `Coverage is ${percent}%; ${wanted}% is required. Add tests for the uncovered lines.`,
  };
};
```

A loop refers to it by the file's name:

```json
{"type": "custom", "name": "coverage-above", "options": {"percent": 85}}
```

The function receives a `context` and the gate as written in the loop:

| `context.`               | Gives                                                                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`                   | Absolute path of the repository                                                                                                                                                                                       |
| `phase`                  | The current phase's definition                                                                                                                                                                                        |
| `exec(command, options)` | Runs a shell command; resolves to `{code, timedOut, output}`, with `cut: true` where only the end of a long output was kept and `ran: false` where the command could not be run. Rejects where the command is refused |
| `evidence(kind, scope)`  | Evidence records of that kind, in this `'phase'` or `'run'`                                                                                                                                                           |
| `outputs()`              | Outputs recorded so far in this run                                                                                                                                                                                   |
| `approvals()`            | Human approvals granted in this phase                                                                                                                                                                                 |
| `artifact(name)`         | The latest render of an artifact: `{path, sha256}` or null                                                                                                                                                            |
| `fingerprint()`          | The working tree's fingerprint now, or null outside git                                                                                                                                                               |
| `changes()`              | Files changed since the phase began, or null if unknowable                                                                                                                                                            |
| `runChanges()`           | Files changed since the run began, in every phase, or null if unknowable                                                                                                                                              |
| `memories(prefix)`       | Active repository memories whose key starts with `prefix`                                                                                                                                                             |
| `phaseSnapshot()`        | The hashes taken when the phase began, by `unchanged` gate id                                                                                                                                                         |
| `wrote(file)`            | Says the gate itself wrote or deleted this file or folder                                                                                                                                                             |

A pass is recorded only for files that did not change while the gates ran, so
another session's edit made mid-judgement does not ride on it. A gate that
writes a file of its own, such as a record in the run's folder, says so with
`context.wrote(file)`; that change is then its own and does not count. An
advance refused this way still counts as a gate evaluation.

It returns `{pass, message}`, and may add an `evidence` object that is stored
with the result. **The message is a prompt**: the agent reads it, so say what
is wrong and what to do.

When the gate cannot judge at all — the tool it needs is missing — return
`{pass: false, evaluated: false, message}`. It still fails; lilcaddie sends the
run to a person instead of spending retries on something the agent cannot
change.

Five things to know:

- **Its imports may name only what you agreed to**, and what Node itself has built in:
  `.mjs`, `.js` and `.json` files under `.lilcaddie/gates/`, where a `.js` file
  is read as a module. An installed package, a file elsewhere in the repository
  and a module written for `require` are refused, and so is anything in a
  `node_modules` folder or another checkout inside `gates/`. The gate is then
  not judged, and says what it asked for. Copy the file there, or run it as a
  command with `context.exec`. This holds for `import` and for
  `createRequire(import.meta.url)`. It does not hold for a file the gate opens or
  starts by its path, such as a worker thread, nor for a gate that sets out to
  get round it: `createRequire` with a path outside `gates/`, or Node's own
  module functions (`registerHooks`, `Module._compile`), load any file. Read a
  gate before you agree to it.
- **It fails closed.** A gate that throws, has a syntax error, has no default
  export or returns anything but `{pass, message}` is a failed gate, and the
  agent is told why.
- **It runs only when judged.** `lilcaddie status`, `loops` and `validate` list
  gate files but never import them. A gate's code runs at the same moment a
  `command` gate would run a shell command from the same repository, with
  the same trust. `context.exec` rejects where the folder it is told to
  run in is missing or outside the repository, or where the machine that runs the sandbox's
  commands refuses the command.
  A refusal ends the judging even if the gate catches it. That holds for every
  command the gate starts before its answer is taken.
- **Wait for each command.** The gate's answer is taken once every command it
  started has ended. One it asks for after that, for example from a timer it did
  not wait for, is not started: its promise never settles, and nobody is told. A
  gate that goes on starting commands after it has answered is not judged.
- **An edit stops the runs it was judging.** A run pins every file under
  `.lilcaddie/gates/` when it starts. Edit one and the run refuses to continue
  until the file is put back or a person runs `lilcaddie repin`. A run started
  afterwards uses the edited gate, or the edited file it imports, at once, even
  in a running MCP server.

`lilcaddie validate` reports a loop that names a gate with no file.

**Types for your editor.** `lilcaddie schema --write` also writes
`.lilcaddie/schema/gate.d.ts`. Name it above the gate and the editor checks
and completes `context` and the return value; nothing is imported when the
gate runs:

```js
/** @type {import('../schema/gate').Gate} */
export default async (context, gate) => {
  // …
};
```

**Trying a gate without a run.** A gate could once be tried only by starting
a run and reaching its phase. Give it cases instead: each is a JSON file in
`.lilcaddie/gate-tests/<gate>/` that says what the gate is given and what it
should answer.

`.lilcaddie/gate-tests/coverage-above/too-low.json`:

```json
{
  "description": "74% is under the bar",
  "options": {"percent": 80},
  "tree": "too-low",
  "expect": {"pass": false, "message": "80% is required"}
}
```

```sh
lilcaddie gate test coverage-above            # every case
lilcaddie gate test coverage-above too-low    # one
```

| Key          | Gives the gate                                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `options`    | What the loop file would pass as `options`                                                                                                                                            |
| `tree`       | A folder beside the case that stands in for the repository; without it, the                                                                                                           |
|              | repository itself                                                                                                                                                                     |
| `outputs`    | The outputs the run is taken to have recorded                                                                                                                                         |
| `evidence`   | How many records of each kind there are: `{"test-run": 2}`                                                                                                                            |
| `changes`    | The files taken to have changed in the phase                                                                                                                                          |
| `runChanges` | The files taken to have changed since the run began, or `null` where that cannot be told. It is what `context.runChanges()` returns. Left out, the gate is given the case's `changes` |
| `expect`     | `pass`, and optionally text its `message` must contain. Without it the                                                                                                                |
|              | answer is only shown                                                                                                                                                                  |

It exits `2` when a case is not answered as expected, so it can be a check
of its own. It records no gate result and opens no store: a case that
passes moves no run. What the gate is given comes only from the case file,
never the command line, and case files are among the definitions
`lilcaddie trust` covers, because some gates run a command taken from their
options.

#### A detector's report as a gate

One custom gate ships with every flow for the case where the check is an
outside program that reports what it found: `detector`. It runs the command
you name, then reads the report that command wrote in SARIF 2.1.0, the format
scanners and linters share. lilcaddie ships no detector and installs none; you
choose one and have it on the machine.

A gate that holds a phase to a user-interface detector:

```json
{
  "type": "custom",
  "name": "detector",
  "id": "ui-detector",
  "options": {
    "command": "your-detector --sarif > reports/ui.sarif",
    "report": "reports/ui.sarif",
    "level": "warning",
    "failedExit": [1],
    "onlyIf": {"key": "has_ui", "equals": true}
  }
}
```

| Option       | Means                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------- |
| `command`    | The detector, run through the shell in the repository's root. Required                    |
| `report`     | The file inside the repository the command writes its SARIF report to. Required           |
| `level`      | The lowest level that counts: `error`, `warning` or `note`. `warning` unless set          |
| `failedExit` | Exit codes that mean the detector could not scan, as a list. None unless set              |
| `timeoutMs`  | How long the detector may run. 20 minutes unless set                                      |
| `onlyIf`     | An output and the value it must have for the gate to apply, as other shared gates take it |

The command is run as you wrote it. A command such as `npx <name>` downloads
and runs whichever version is newest that day: have the detector installed as
one of the project's own dependencies, or name its version in the command
(`npx <name>@<version>`), so that what runs is what you agreed to.

What it decides, and from what:

- **Findings come from the report, never from the exit code.** Detectors do
  not agree on exit codes: one exits 1 when it finds something, another 2. A
  result counts when it is at or above `level`, is not suppressed in the
  report, and is a problem found (its `kind` is `fail` or unset). A result
  with no level takes its rule's default, or `warning`.
- **It fails on any counted finding**, naming the first 50 as
  `file:line: [rule] message` and saying how many there are.
- **"Could not scan" is not "found nothing" and not "found something".** The
  gate is not judged (`evaluated: false`, so the run goes to a person
  instead of spending retries) when the command cannot start, writes no
  report, writes one that is not SARIF 2.1.0, lists no run or is over 20 MB, exits with a
  code in `failedExit`, exits non-zero with nothing counted in its report, or
  when the report itself says a run did not succeed.
- **The report is read from the file, not from what the command prints**:
  printed output is kept only up to 64,000 characters and mixes both streams.
  A detector that only prints its report is run with the shell's redirection,
  as above, and the folder it redirects into must already exist. A report left by an earlier run is deleted before the command
  starts; a file at that path that is not a report is never deleted, and the
  gate stops for a person.
- **Its findings can be waived, by a person.** Up to 2,000 findings are
  handed over one by one, so `lilcaddie waive ui-detector --scope finding …`
  (or `file`, `path`, `everywhere`) covers them as it covers a `grep` gate's.
  An agent's `waiver_record` is refused for this gate.

The command is code from the loop file, so it runs only after a person has
run `lilcaddie trust`, like every gate command. What was tried: the gate's
tests run it against a stand-in detector, and it was run by hand, on Windows,
with Semgrep 1.187 as the detector (`semgrep scan … --sarif --output
reports/semgrep.sarif src`), in a throwaway project whose one phase the
engine judged: three findings failed the phase, a project with none moved
on, and a missing program, a missing rules file and a time limit were each
"not judged" or a failure. That trial met one thing worth knowing: on Windows
Semgrep stops with an encoding error while writing its report unless
`PYTHONUTF8=1` is set, and leaves an empty file; the gate said nothing was
judged. It has not been run against a user-interface detector, in a run a harness
drove, or with a redirected report on every shell lilcaddie supports.

### Skills and commands for every harness

Each harness reads skills and custom commands from its own folders, in its
own format. Keep one copy in `.lilcaddie/` and let `sync` write the rest:

```
.lilcaddie/skills/<name>/SKILL.md   →  .claude/skills/<name>/     (Claude Code)
  (plus any files beside it)         .agents/skills/<name>/     (Codex, Gemini CLI, OpenCode, Copilot CLI)

.lilcaddie/commands/<name>.md       →  .claude/commands/<name>.md
                                     .opencode/commands/<name>.md
                                     .gemini/commands/<name>.toml
```

A command is a prompt, with `$ARGUMENTS` where the user's words go and an
optional description:

`.lilcaddie/commands/fix-issue.md`:

```
---
description: Fix a numbered issue
---
Fix issue $ARGUMENTS. Start with loop_status.
```

```sh
lilcaddie sync            # write the harness files
lilcaddie sync --check    # exit 2 if any of them has drifted; for CI
```

`sync` records what it wrote in `.lilcaddie/sync.lock.json`, so it can tell its
own files from yours. It will not overwrite a file it did not write, or one
that was edited after it wrote it; it names the file and stops, having
written nothing. `--force` replaces them. A source that is deleted has its
generated files removed. `--harness <name>` limits it to some harnesses.

Commit the lockfile and the generated files, so a clone works without running
anything. A phase names the skill an agent should use with `"skill": "<name>"`.

The Claude Code layout follows its documentation; the others follow
their vendors' documentation and **have not been run in those harnesses**.
Codex has no project command format lilcaddie knows of, so it gets skills only.

For skills and commands of your own in every repository, put them in
`~/.lilcaddie/skills/<name>/SKILL.md` and `~/.lilcaddie/commands/<name>.md` and
run `lilcaddie install` again: it writes them out to each harness's folders in
your home directory, beside lilcaddie's own, and never replaces a file there
that it did not write.

### Commands from agents.toml

lilcaddie shares `agents.toml` with
[dotagents](https://github.com/getsentry/dotagents), Sentry's package manager
for agent skills. dotagents installs skills, MCP servers and hooks from that
file; it has no notion of commands. lilcaddie adds one, in the same style:

```toml
version = 1
agents = ["claude", "codex"]

[trust]
github_orgs = ["myorg"]

[[commands]]
name = "fix-issue"
source = "myorg/agent-commands"
ref = "v1.2.0"

[[commands]]
name = "ship"
source = "path:../shared-prompts"
path = "release/ship.md"
```

```sh
lilcaddie commands install           # fetch, install, and write out per harness
lilcaddie commands install --check   # offline; exit 2 if anything is out of line
```

Each command is fetched into `.lilcaddie/commands/<name>.md`, and from there
`sync` writes it out for every harness, exactly as it does a command you
wrote yourself.

| Field    | Meaning                                            |
| -------- | -------------------------------------------------- |
| `name`   | The command's name: lower case, digits and hyphens |
| `source` | Where it comes from; the forms below               |
| `ref`    | Optional tag, branch or commit to pin to           |
| `path`   | Optional file, or folder, inside the source        |

| Source                   | Is                                                                   |
| ------------------------ | -------------------------------------------------------------------- |
| `owner/repo`             | A GitHub repository (GitLab if `defaultRepositorySource = "gitlab"`) |
| `owner/repo@v1.2.0`      | The same, pinned                                                     |
| `https://github.com/o/r` | A repository by URL                                                  |
| `git:<url>`              | Any git server: `https://`, `ssh://`, `git@`, `file://`              |
| `path:<dir>`             | A directory, relative to the repository root                         |

Without a `path`, a command named `fix-issue` is looked for at
`commands/fix-issue.md`, `.lilcaddie/commands/`, `.agents/commands/`,
`.claude/commands/`, then the top of the source.

What to know:

- **`[trust]` is honoured.** With a `[trust]` table, a source must match
  `github_orgs`, `github_repos` or `git_domains`, by dotagents' own rules, and
  that is checked for every command before anything is fetched. Without the
  table, every source is allowed. Local sources are always allowed.
- **Nothing fetched is run.** Only `git` runs, to fetch. A command is text;
  the repository is read without being checked out.
- **A lockfile records what was installed**, in
  `.lilcaddie/commands.lock.json`: the source, the commit it resolved to and
  the hash of the file. lilcaddie will not replace a command you wrote by hand
  or edited after installing; it names the file and stops. `--force`
  replaces it. A command you stop declaring is removed.
- **It does not disturb dotagents.** dotagents ignores the `[lilcaddie]` and
  `[[commands]]` tables and keeps them when it edits the file (checked
  against dotagents 3.5.0). lilcaddie, for its part, never rewrites
  `agents.toml`: it creates one if there is none, and appends its own table
  if that is missing.
- **Which harnesses** lilcaddie writes for comes from `[lilcaddie] harnesses`,
  else from `agents`. Gemini CLI and Copilot CLI can only be named in
  `[lilcaddie]`: lilcaddie writes neither into `agents`, where dotagents
  rejects a name it does not know.

Fetching from a private repository uses your own git credentials. lilcaddie
never asks for a password: if git would prompt, the fetch fails and says so.

### Editor support

`lilcaddie init` writes a JSON Schema for each kind of definition file into
`.lilcaddie/schema/`, generated from the same schemas lilcaddie parses with. A
file that names one gets completion and inline errors in any editor that
understands JSON Schema:

```json
{
  "$schema": "../schema/loop.schema.json",
  "name": "bugfix",
  "phases": []
}
```

`lilcaddie schema --write` refreshes them after an upgrade, and
`lilcaddie schema loop` prints one.

## Status

| Area                                                                                                                                                                                                                                                                                | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store: SQLite, append-only hash-chained ledger                                                                                                                                                                                                                                      | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Loops, twelve gate types, policy                                                                                                                                                                                                                                                    | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Observed evidence, observe mode, `allow`, the "could not be judged" outcome                                                                                                                                                                                                         | Built, tested; freshness and `allow` need git                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Invariants and break-glass; pinning of policy and custom gates                                                                                                                                                                                                                      | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Ledger head anchoring, `conformance`, signed approvals                                                                                                                                                                                                                              | Built, tested. Signing is opt-in; the passphrase prompt was run on a Windows console only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Engine: runs, evidence, outputs, decisions, human approval                                                                                                                                                                                                                          | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Orchestrator: routes, epochs, hop budget, no-progress halt                                                                                                                                                                                                                          | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Memory and deterministic artifacts                                                                                                                                                                                                                                                  | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Activity record of every tool call and command                                                                                                                                                                                                                                      | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lilcaddie` CLI                                                                                                                                                                                                                                                                     | Built, tested; used on this repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Code map: TS, JS, Java, Kotlin, C#, Rust, Zig, HTML, Python, Go                                                                                                                                                                                                                     | Built, tested; used on this repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Architecture map: the parts, their connections, advice and rules, on the dashboard, with `lilcaddie map part` and with `map_part`                                                                                                                                                   | Built, tested; used on this repository, where the live dashboard was seen on the whole application's page only. `map_check` was **not run in a real sandbox container**, and the page was not tried with a screen reader                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| MCP server, thirty-eight tools                                                                                                                                                                                                                                                      | Built, tested; driven by a model in Claude Code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Hub (`lilcaddie hub`): agents' messages recorded, then handed at once to subscribers                                                                                                                                                                                                | Built, tested on Windows only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Messages handed to a session by its hooks: at start, with a prompt, after a tool call, before it stops; a message to a name goes to the first session of that name to ask                                                                                                           | Built, tested with documented payloads; **not run in any harness**, and a session that is idle is not reached                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Who a message is from: set by the interface, not by the agent, and recorded with which interface sent it                                                                                                                                                                            | Built, tested. A guardrail, **not a security boundary**: a process that can write the project's files can still forge a message                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A2A server (`lilcaddie a2a`): each agent reachable over Agent2Agent v1.0 with `@a2a-js/sdk`                                                                                                                                                                                         | Built, tested with the SDK's own client on Windows; **no outside agent has called it**, v0.3 callers are refused, and tasks are kept in memory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| MCP with Codex, Gemini CLI, OpenCode, Copilot CLI                                                                                                                                                                                                                                   | Expected from the protocol; **not tried**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Hook adapters                                                                                                                                                                                                                                                                       | Built, tested with documented payloads; every hook run in Claude Code, **none in Codex or Gemini CLI**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Custom gates from `.lilcaddie/gates/`                                                                                                                                                                                                                                               | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Rule packs (`standards` gate, `lilcaddie standards`, the `bind` flow): ASVS 5.0.0, NIST SP 800-63B, CWE and patterns as fixed checks                                                                                                                                                | Built, tested, with real `node:http` and adapter processes. **Not run by a model**; adapters shipped for Node and Python only; `http` checks need the service already running                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Site themes: reading `DESIGN.md` (`lilcaddie design check`) and writing its CSS (`lilcaddie design build`)                                                                                                                                                                          | Built and tested, and tried on Google's own example files, in Tailwind 4.3.5 and in Chrome. The gate, the rule packs and the flows around it are **not built**: see [`design/site-design.md`](design/site-design.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `sync` of skills and commands to each harness                                                                                                                                                                                                                                       | Built, tested; layouts for Codex, Gemini CLI, OpenCode, Copilot CLI **not tried**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| JSON Schemas, `validate`, `hooks install`, `mcp config`                                                                                                                                                                                                                             | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `setup`: harness detection, MCP entry, commands, skills                                                                                                                                                                                                                             | Built, tested; run on Windows only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Commands from `agents.toml` (shared with dotagents)                                                                                                                                                                                                                                 | Built, tested against local and `file://` git sources; not against GitHub                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Six flows: feature, bug, migration, tech-debt, product-idea, security                                                                                                                                                                                                               | Built; each driven end to end in tests with stand-in tools                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `pr-sync` flow, and its `pr-synced` and `pr-threads` gates                                                                                                                                                                                                                          | Built; driven end to end in tests, in a real git repository with a local remote and recorded answers standing in for `gh`. **Not run by a model, and not on a real pull request**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `agent-instructions` flow                                                                                                                                                                                                                                                           | Built; driven end to end in tests with a stand-in command, in a real git repository. The loop it was made from was run once by Claude Code, on this repository; **the flow as shipped has not been run by a model**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `quick` flow, and its `change-size` gate                                                                                                                                                                                                                                            | Built; driven end to end in tests with stand-in commands, in a real git repository. The gate counts the files changed since the run began, not per phase. **Not run by a model**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `task` flow: a spec, a plan, tests first, a review by a separate session, for work of at most 25 files                                                                                                                                                                              | Built; driven end to end in tests with stand-in commands, in a real git repository. Its `change-size` gate counts the files changed since the run began. `init` and `setup` do not install it. It is **not run by a model**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `testing` flow, and its `tests-repeat` gate: flaky tests, the pyramid, Arrange-Act-Assert, scenarios and an adversarial review                                                                                                                                                      | Built; driven end to end in tests, with a script standing in for a test runner. **Not run by a model, and not on a real suite**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `spike` flow: an investigation of new work that ends in findings and a verdict                                                                                                                                                                                                      | Built; driven end to end in tests with written documents standing in for the investigation, in a real git repository. **Not run by a model**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `--json` on the read commands                                                                                                                                                                                                                                                       | Built, tested. The documents are version 1 and have had no outside reader yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Secrets taken out of prompts, recorded calls, memories, goals and evidence                                                                                                                                                                                                          | Built, tested. By shape and by your environment's own values only: **a secret of no known shape is kept**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `memory list`, `memory retire`                                                                                                                                                                                                                                                      | Built, tested. Retiring is human-only and is not signed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `lilcaddie ci`                                                                                                                                                                                                                                                                      | Built, tested against real git repositories on Windows. **Never run in a CI job**; the workflow in this page is written from GitHub's documentation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lilcaddie ci --status`, `lilcaddie pr evidence`                                                                                                                                                                                                                                    | Built; tested against recorded answers standing in for `gh`, in real git repositories with a real record. **Never run against a real pull request**, and `gh` itself has never been started by either                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `lilcaddie land`                                                                                                                                                                                                                                                                    | Built, tested against real git repositories on Windows. **Has not landed real work** brought back by `lilcaddie run`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `gate test`, and `gate.d.ts`                                                                                                                                                                                                                                                        | Built, tested. No editor has been pointed at the types                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lilcaddie usage`: tokens by run and by phase                                                                                                                                                                                                                                       | Built, tested with recorded readings. Tokens are still read for Claude Code only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lilcaddie brief`, and notices sent to an address of yours (`notify.json`)                                                                                                                                                                                                          | Built, tested with a stand-in for the network. No notice has been sent to a real push service, and no brief has been read on a phone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `lilcaddie away`, `doctor --away`, `notify test`; `stalled` and `limit` notices, quiet hours, a heartbeat                                                                                                                                                                           | Built, tested with a stand-in for the network and a clock set by the test. **Never left running for a day, and no notice or heartbeat has gone to a real service**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| The viewer on a phone's home screen, checks on an Inbox item, the **The last day** page                                                                                                                                                                                             | Built; the server's side is tested. **Not opened on a phone**, and an iPhone is given no icon it will use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie run --waits`: wait and start every harness again                                                                                                                                                                                                                         | Built, tested with stand-in agents. **No harness has been waited for at a real usage limit**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lilcaddie run --retries` and `--stall-minutes`: try a failed round again, stop a quiet one                                                                                                                                                                                         | Built, tested with stand-in agents and a real command. **No harness has been retried or stopped for quiet**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `lilcaddie run --from-queue`: accepted work driven from the queue                                                                                                                                                                                                                   | Built, tested with a stand-in for the sandbox. One piece has been driven in a real container, with Claude Code on Windows: a one-phase loop in a throwaway repository, which came back on its branch and was marked done. **Not tried: more than one piece, a piece that does not complete, or any other harness**, and no bundle comes back from a container                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The team board, step 1: a piece of work names where it came from, local or a GitHub issue                                                                                                                                                                                           | Built, tested with real stores in temporary folders, with a database built from migrations 0000 to 0014 and then opened by the new build, and once with a store the released 0.1.5 had made: the new build migrated it and read its pieces as local, and 0.1.5 could still open it afterwards, showing a linked piece without its issue. `work list`, its `--json`, the agent's `work_list` and the dashboard's Work page show the issue a linked piece names; one issue has one piece; `conformance` holds a piece's source to the event that added it. No command and no tool makes a linked piece: only a test has. The badge on the Work page was seen in a browser at five widths, with a long name wrapping at the narrowest. **Not tried: any build older than 0.1.5 on a migrated store; a linked piece that has been accepted, taken or finished. Not built: anything that reads GitHub, `lilcaddie work sync` and the five steps after this one** |
| `--own-record` and `lilcaddie run --from-queue --at-once`: runs of one repository beside each other in the sandbox                                                                                                                                                                  | Built, tested with stand-ins for Docker and for the driving. `sandbox run --own-record` was run twice at once in real containers on Windows, with a shell script as the agent: both runs completed, each came back as a branch with its bundle, and their records were removed; a third that did not complete kept its record. **Not tried: `--at-once` itself (it is a person's command), any harness, or two harnesses on one login.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `--kept`: reading, answering and driving on a run that stopped on a record of its own; `lilcaddie sandbox kept`                                                                                                                                                                     | Built, tested with stand-ins for Docker. In real containers on Windows, with a shell script as the agent: a run stopped for approval on a record of its own, its record and branch were kept, and `sandbox kept` and `status --kept` read it from a copy of its branch. The owner then typed `approve --kept`, which approved the run on its own record, and `run --kept`, which judged it before any agent was started: it completed in no rounds with its branch unchanged. Settling the record afterwards failed at that terminal, because the question of where the run stood was asked with the run's terminal option; that is fixed, and typing `run --kept` again at that terminal settled it: the bundle was kept, the run noted here, and its volume and note removed. **Not tried: `abort --kept`; a run that goes on to more work after its approval; any harness.**                                                                             |
| `lilcaddie device listen`: an approval page that stays open                                                                                                                                                                                                                         | Built, tested with a passkey made in software. **Not used with a real phone, and not run in a container**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lilcaddie report`, and the `insights_report` tool: what happened, as one page                                                                                                                                                                                                      | Built, tested; run on this repository's own record. **Not yet read by a person on a phone**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `work accept` with several ids                                                                                                                                                                                                                                                      | Built, tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The work queue (`lilcaddie work`), and a trusted repository vouching for its worktrees                                                                                                                                                                                              | Built, tested with real git worktrees on Windows. **No agent has taken work from it by its own call**: the one piece worked so far was handed out by `lilcaddie run --from-queue` (above). The tools an agent takes work with, `work start` and run bundles have rows of their own below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| MCP tools for the queue; a server that refuses once lilcaddie is rebuilt under it                                                                                                                                                                                                   | Built, tested. The refusal was seen with a stand-in build folder, **not yet in a harness session**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `work start`, run bundles (`lilcaddie bundle`), `case freeze`                                                                                                                                                                                                                       | Built, tested with real git worktrees and signed approvals on Windows. Seals and known checkouts are built. **No bundle has crossed machines**, and no seal has been checked on a machine other than the one that made it; `case replay` has been run with stand-in commands only, and before 2026-12-03 it failed in any project with a loop that renders a report                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A run's record carried with its commits (`claim on`, `bundle attach`, `bundle check`)                                                                                                                                                                                               | Built, tested with real git repositories and real commits on Windows. **No record has been pushed to or fetched from a remote**, no code host's squash has been seen, and it has not run in a CI job                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Sending records to a Clubhouse server (`lilcaddie clubhouse`)                                                                                                                                                                                                                       | Built, and tried on one Windows machine against a running server: runs sent at both levels, changed on the way, held back and delivered later. **No organisation has used it**, and it has not been tried with the record in the sandbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| The Clubhouse server and its page (`apps/clubhouse-api`, `apps/clubhouse-web`)                                                                                                                                                                                                      | Built, tested against PostgreSQL, and started from the supplied containers on one Windows machine. Accounts of the server's own, and projects, are built and tested; signing in with a company account is tested against a stand-in for an identity provider only. **Neither part is published or released**, and it has not been tried behind an HTTPS proxy or with a real identity provider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Application profile, `app_context`, context-file block                                                                                                                                                                                                                              | Built, tested; used on this repository. Block seen loaded by Claude Code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onboard` flow                                                                                                                                                                                                                                                                      | Built, tested; run once from `/lilcaddie-onboard` in Claude Code; approved by a person                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `incident` flow: an outage or an unexplained failure, from triage to a postmortem                                                                                                                                                                                                   | Built; driven end to end in tests with stand-in tools. No real incident has been run through it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `teach` flow: a student model taught to a teacher model's benchmark score                                                                                                                                                                                                           | Built; driven end to end in tests with stand-in models. No run with real models yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tune` flow: one change to a loop's instructions or a skill, measured on frozen cases                                                                                                                                                                                               | Built, tested. Its gates were run for real in a Linux container, each starting `tune replay` on clones: once with a script standing in for the agent, then with Claude Code. The whole flow has been run once from the machine with a person: on a throwaway repository, one sentence added to a phase's instructions took a cheaper model from 0.69 to 1.00 over four cases, the owner approved it twice, and `tune apply` put it in place. **Two replays a case, so the size of the gain is not established**, and no token reading has been compared                                                                                                                                                                                                                                                                                                                                                                                                     |
| `perf` flow: one algorithm made faster, proven against a reference and timed against the original                                                                                                                                                                                   | Built, tested, with scripts that wait a set time standing in for the algorithm. **No run on a real algorithm has been made**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Security phase in `feature`, `bug`, `migration`, `tech-debt` and `product-idea`; Semgrep, Trivy, Gitleaks                                                                                                                                                                           | Built; tests use stand-ins. Run by hand with the real three, Windows only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Viewer (`lilcaddie view`): a workbench of five areas, live, on 127.0.0.1; buttons that approve, reject, end a run and agree to definitions (the buttons: tested, and tried once in the built-in browser on Windows)                                                                 | Built, tested; used on this repository, in Chrome on Windows only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Viewer (`lilcaddie view`): a workbench of five areas, live, on 127.0.0.1; buttons that approve, reject, end a run, agree to definitions, stop sandbox containers and clear what the sandbox left in Docker (the buttons: tested, and tried once in the built-in browser on Windows) | Built, tested; used on this repository, in Chrome on Windows only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A run's page lists the documents the run wrote and opens each to be read                                                                                                                                                                                                            | Built, tested; read in the browser pane on Windows, wide and at phone width, with this repository's one feature run. No other flow's run, and no run in a worktree of its own, has been looked at                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A system design with diagrams: the `feature` flow writes `design.md`, the run's page draws it                                                                                                                                                                                       | Built, tested. The gates ran in tests only: **no real run has written a `design.md`**. The page was seen drawing a flowchart and a sequence diagram written by hand, in a throwaway project, in the browser pane on Windows, in both themes and at phone width. A repository set up earlier has the new gates only after its flows are updated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A run's page draws what the run reached for, as a network that lights up, can be played back and can be held still                                                                                                                                                                  | Built, tested; seen in headless Edge on Windows with this repository's own runs. **Not watched while a run was working.** The project's web page plays back a made-up run with the same code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Viewer from a phone: other names it answers to (`--host`), a kept key (`--keep-key`), a link in a notice                                                                                                                                                                            | Built, tested with requests sent under those names. **Not opened from a phone**, and no private network's proxy has carried a request to it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Viewer's Who is working page: every session heard from in a day, across your applications                                                                                                                                                                                           | Built, tested with recorded sessions; **not yet seen in a browser with real sessions**. Tokens are read for Claude Code only, and a subscription is not recorded                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A phase for one agent (`by`), or apart from another's (`apartFrom`)                                                                                                                                                                                                                 | Built, tested with sessions named by `LILCADDIE_AGENT`. **No two harnesses have worked a run under it**. The driver gives a round to the first harness named that may do the phase (its own row is below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| File reservations (`files_reserve`, `lilcaddie files`)                                                                                                                                                                                                                              | Built, tested with hook payloads as documented. **No harness has been refused a write by one**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Viewer's Agents page: who is talking to whom, tasks handed over, the messages                                                                                                                                                                                                       | Built, tested; seen once in headless Edge on Windows with messages sent by hand, **none sent by an agent in a harness**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Viewer's Applications and Work pages: the repositories on your list, and each checkout's branch and run                                                                                                                                                                             | Built, tested; seen in headless Chrome on Windows with a demonstration repository. **Worktrunk's part not tried**: it is read from its documented output                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Prompts and token use, recorded by the hooks                                                                                                                                                                                                                                        | Built, tested; tokens are read for Claude Code only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A trial of a harness (`lilcaddie harness try`)                                                                                                                                                                                                                                      | Built, tested with stand-ins for the harness. **No trial has been run with any real harness**, and none of the four start lines has been run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Autonomous driver (`lilcaddie run`)                                                                                                                                                                                                                                                 | Built, tested, in the sandbox only. It has driven Claude Code through two small loops in a real container, on Windows; **no other harness has been driven by it**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Driver: several harnesses, a harness per phase, handing on when one fails                                                                                                                                                                                                           | Built, tested with stand-ins for the harnesses. **No two real harnesses have shared a driven run**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Driver over the Agent Client Protocol (`--via acp`), with `@agentclientprotocol/sdk`                                                                                                                                                                                                | Built, tested against the SDK's own agent side. Claude Code's adapter was started in a real image as far as a refused prompt (not logged in). **No harness has done a turn over it**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Approval from a device (`lilcaddie device`): a passkey as an approver                                                                                                                                                                                                               | Built, tested with a passkey made in software, through the real server and the approval gate. **No phone has made or used one, and `device approve` has not run in a container**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Answering from the chat (`device add --site`, `device link`, `device answer`)                                                                                                                                                                                                       | Built, tested; a local copy of the page was driven in desktop Chrome with a passkey made in software. **No real phone has been tried**, and the page is on the website only once a release has put it on `main`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Docker sandbox (`lilcaddie sandbox`)                                                                                                                                                                                                                                                | Built, tested; lilcaddie's server and record in it, used by Claude Code once. Claude Code has worked inside it, in a throwaway repository on Windows; **no other harness has**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `sandbox usage`, `sandbox clear`, the copies line in `doctor`                                                                                                                                                                                                                       | Built, tested without Docker. `sandbox usage` was run against Docker Desktop on Windows (2026-12-03) and matched `docker system df`. **`sandbox clear` has removed nothing yet**: it refuses where nobody is at a terminal, so its listing and `--remove` were tried only in tests, with what this machine's Docker printed as their data. No `--json`. The dashboard has a Sandbox page that reads the same figures, with the buttons that stop sandbox containers and clear what the sandbox left in Docker                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Sandbox: the files your machine runs afterwards read-only to the agent; the image at chosen versions                                                                                                                                                                                | Built, tested; run once in a real container on Windows. A run works on a copy unless `--in-place`. **The network is open unless `--network allow`**, which only Claude Code has been run through, and a gate's command still runs the agent's own tests on your machine                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `install`, `uninstall`: lilcaddie in your own harness settings, for every repository                                                                                                                                                                                                | Built, tested, and its launchers run on Windows; **not run in a real harness from the home directory**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| The Claude Code plugin: the npm package as a plugin, with `setup`, `update` and `doctor` that know it                                                                                                                                                                               | Built, tested. Installed, updated and run in headless Claude Code 2.1.337 sessions on Windows, from an npm registry on the same machine; in the npm package from 0.1.9; **no marketplace to install it from yet, and not tried on macOS or Linux**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Published packages                                                                                                                                                                                                                                                                  | Yes, on npm: `lilcaddie` (the CLI, from 0.1.0) and `@lilcaddie/mcp` (the MCP server on its own, from 0.1.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Tested on                                                                                                                                                                                                                                                                           | Windows 11 on the machine it is written on; CI runs the suite on Linux and Windows for every push to `develop` or `main` and every pull request, the Clubhouse server's tests on Linux only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The design and its reasons are in
[`docs/ARCHITECTURE.md`](ARCHITECTURE.md); the agreed order of work is
in [`docs/ROADMAP.md`](ROADMAP.md).

## Developing lilcaddie

```sh
mise run setup  # or, with Node and pnpm already there: pnpm install && pnpm build
pnpm verify     # build + typecheck + lint + test, then format check
```

| Command                                     | Does                                        |
| ------------------------------------------- | ------------------------------------------- |
| `pnpm build`                                | Compile every package, in dependency order  |
| `pnpm dev`                                  | Compile in watch mode                       |
| `pnpm test`                                 | Run the test suites                         |
| `pnpm lint`                                 | Type-aware Oxlint                           |
| `pnpm format`                               | Format with Prettier                        |
| `pnpm --filter @lilcaddie/core test`        | One package's tests                         |
| `pnpm --filter @lilcaddie/core db:generate` | Regenerate migrations after a schema change |

```
apps/
  cli/                 the command line (`lilcaddie`)
  mcp/                 the MCP server (`lilcaddie-mcp`)
  clubhouse-api/       the Clubhouse server, in Kotlin
  clubhouse-web/       its web page, in React
packages/
  shared/              zero-dependency primitives: errors, hashing, ids, env
  core/                the engine: store, loops, gates, orchestrator, memory, artifacts
  standards/           the rule-pack library: controls, patterns, example bindings, adapters
  harness/             per-harness adapters: hooks, settings, sync, setup, and the flows
  ui/                  the components both web pages are built from
  viewer/              the web page behind `lilcaddie view`
  testing/             helpers shared by the test suites
  typescript-config/   the one tsconfig every package extends
  oxlint-config/       the one Oxlint config every package extends
docs/                  architecture, engineering rules, roadmap
site/                  the project's web page, published to GitHub Pages
```

Imports point one way: apps import packages, `core` imports `shared` and
`standards`, and never the reverse.

`pnpm build` needs JDK 25, for the Clubhouse server. `pnpm test`, and so
`pnpm verify`, also needs a running Docker with Linux containers: the server's
tests use a real PostgreSQL, and fail where there is none.

Start with [`CONTRIBUTING.md`](../CONTRIBUTING.md), then
[`docs/ENGINEERING.md`](ENGINEERING.md), which is binding: Google
TypeScript style, how outside data and failure are handled, and one source
of truth per fact, as numbered rules with
examples from this codebase. Checks cannot be switched off from inside a
source file. Agents start from [`AGENTS.md`](../AGENTS.md).

## License

Copyright 2026 Chris Cooley.

lilcaddie is licensed under the
[MIT License](https://opensource.org/license/mit); the terms are in
[`LICENSE`](../LICENSE). It is open source.

- Anyone may use it, change it, share it and sell it, at work included.
- Whoever passes on a copy passes on the licence terms and the copyright
  notice with it.
- No right to the name "lilcaddie" or its logo is granted.
- It comes as is, with no warranty and no liability.

Third-party files keep their own licences, which sit beside them
(`packages/core/vendor`, `packages/viewer/src/web/fonts`,
`packages/ui/src`).
