# @lilcaddie/viewer

A local web page that shows a project's workflows, live: which are running,
where each run is, how its gates came out, and what it recorded and called.

```sh
lilcaddie view            # opens http://127.0.0.1:4747/ in your browser
lilcaddie view --port 0   # any free port
lilcaddie view --no-open  # print the address only
```

It is for watching, and for four decisions. A viewer that a person started
at a terminal puts a button beside the commands `lilcaddie approve <id>`,
`lilcaddie reject <id>`, `lilcaddie abort <id>` and `lilcaddie trust`
wherever a page shows one. The button asks first, then does what the
command does. Everything else stays a command to copy.

One page has buttons of its own. **Sandbox** (`#/sandbox`) lists the
containers the sandbox started, the memory each uses now and what the
sandbox holds on disk, and in a viewer whose buttons are on it offers three
things: **Stop** beside a container, **Free memory**, which stops every
running helper container (each starts again when next needed), and **Clean
up…**, which removes what `lilcaddie sandbox clear --remove` removes. Each
lists what would go, as planned at that moment, before anything goes
(`src/sandbox.ts`, `src/web/sandbox_page.tsx`):

- The viewer still starts no program. `lilcaddie view` hands it a
  `SandboxDesk` (`apps/cli/src/commands/sandbox_desk.ts`), which asks Docker
  with the same commands `lilcaddie sandbox usage` and `clear` use, plus
  `docker stats` for memory. A viewer given none (one inside the sandbox,
  where there is no Docker to ask) says the page is not available.
- Reading is `GET /api/sandbox`, and needs the viewer's key like every
  other read. A plan is `POST /api/sandbox/plan` and carrying it out is
  `POST /api/sandbox/act`: both are held to everything `/api/act` is, so a
  read-only viewer does neither.
- Carrying out sends back the digest of the plan the dialog listed. If what
  would go has changed since, nothing is removed.
- Only containers carrying the sandbox's label can be stopped. The login,
  the images and every repository's record are never removed from the page;
  a record is removed only by `lilcaddie sandbox clear --state-of`, typed.

**What a button is, and when there is none** (`src/act.ts`,
`src/web/acting.tsx`):

- The button calls the engine operation the command calls
  (`approveRun`, `approveDecision`, `rejectDecision`, `abort`,
  `recordTrust`), in the viewer's own process, recorded with the actor
  `viewer:<who started it>`. No command is spawned.
- `lilcaddie view` gives the viewer its buttons only where a terminal is
  attached, outside the sandbox, and without `--host`, `--listen`,
  `--keep-key` or `--read-only`. The server leaves them off inside an
  agent's process whatever it was given, and the engine refuses there too.
- A request to act is one `POST` to `/api/act`: it needs the viewer's key,
  the loopback name the viewer listens under, an `Origin` that is the
  viewer's own, a JSON body of one known shape, and at most 16 KB.
- Agreeing to definitions sends the digest of what the page listed; if the
  files changed since, nothing is agreed to.
- Before a run is approved, the dialog lists what the run rested on. Its
  button stays off while that is being read, or where it cannot be.
- A signing key with a passphrase: the dialog asks for it, the server uses
  it for that one signature and keeps nothing.
- **What it does not prove.** A press shows that someone holding the
  viewer's address pressed it, not that a person did: an agent that can
  read the address, or drive the browser the page is open in, can press
  too. A signing key with a passphrase is what makes a press yours.
  `--read-only` turns the buttons off.

**The address it prints carries a key, and the record is shown only to a
page opened from it.** The key is made anew each time the viewer starts.
Opening the printed address hands it to the server once, which keeps it in a
cookie the page's scripts cannot read and no other site's request carries
(`HttpOnly`, `SameSite=Strict`), and sends the browser on to the plain
address. Everything under `/api/` is refused without it (or without
`Authorization: Bearer <key>`, for a script). The reason: the record holds
prompts, commands and their output, and being on the machine is not being
you. Another user is on it, and so is any container that can reach the port.
The `Host` check stops a web page elsewhere; it does not stop them.

**From another device of yours.** The viewer listens on the loopback
address unless `--listen` names another. `--host <name>` adds a name it answers to: the
one your private network gives the machine, whose own proxy, or a port your
SSH app forwards, carries the request here. `--keep-key` holds requests to
a key kept in `~/.lilcaddie/viewer.key` in place of a new one, so a saved
address goes on working, and gives its cookie thirty days. Neither is a
way in by itself: the name is checked and the key is still asked for.
Because the page a phone shows is served by this machine, it is for
looking: a viewer given `--host` or `--keep-key` has no buttons.

| Module                     | Holds                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/api.ts`               | The shapes the server sends, as zod schemas the page parses with                                              |
| `src/snapshot.ts`          | Building those shapes from an engine                                                                          |
| `src/teach.ts`             | Building what the Teach page shows, from the store and a teach run's files                                    |
| `src/diff.ts`              | A line-by-line comparison of two texts                                                                        |
| `src/agents.ts`            | Building what the Agents page shows, from the messages agents sent each other                                 |
| `src/applications.ts`      | The person's list of applications, and the work in each                                                       |
| `src/fleet.ts`             | Who is working: the sessions each checkout's hooks recorded, across the applications                          |
| `src/architecture.ts`      | What the Architecture page shows: the engine's view of one part, as an agent is given it                      |
| `src/live_runs.ts`         | The runs going now across every checkout and application: what the first page lists                           |
| `src/act.ts`               | What a button does: the engine operation of the command it stands beside                                      |
| `src/sandbox.ts`           | The desk the viewer asks about the sandbox's containers through, and what the Sandbox page is sent            |
| `src/key.ts`               | A viewer key kept between starts, for a page opened from another device                                       |
| `src/work.ts`              | Work in progress across a repository's checkouts, and `hasRecord`: whether a checkout has a record of its own |
| `src/worktrunk.ts`         | What Worktrunk knows about those checkouts, when it is installed                                              |
| `src/visuals.ts`           | A run's screenshots and what reviewing them found; the one place a picture of the repository's is read        |
| `src/documents.ts`         | A run's documents: the reports lilcaddie rendered and the files in the run's folder, and one's text           |
| `src/server.ts`            | `startViewer`: the HTTP server                                                                                |
| `src/wide_reads.ts`        | Asking a thread of its own for what is read across checkouts, one at a time                                   |
| `src/wide_reads_worker.ts` | That thread’s script: it reads what it is asked for and answers with it                                       |
| `src/installed.ts`         | Finding a file or folder that was installed beside the code, such as the built page                           |
| `src/index.ts`             | The package's exports                                                                                         |
| `src/docs/`                | lilcaddie's guide, as data: drawn by the Docs page and written out as `site/docs.html`                        |
| `src/web/`                 | The page: React, built from shadcn/ui components, with React Flow for the diagram                             |
| `src/web/ui/`              | shadcn/ui's components (MIT), ported to this repository's rules                                               |
| `src/web/kit.tsx`          | The viewer's own building blocks, made from those: page header, section, badges, filters, command line        |
| `src/testing/`             | Helpers for the tests alone: as much of a browser's page as drawing and using the diagram needs               |

## What it shows

The viewer is laid out as a workbench, like the editor it sits beside. A
column down the left names the repository and its branch, offers the way to
anything by name (Ctrl K), and lists five areas, each the answer to a
question a person opens the viewer with. Under them it lists what is
running now, by name, and at its foot the guide, the glossary, the theme and
whether the page is live. An area with more than one page shows them as
tabs above the page. On a narrow screen the areas are a row along the
bottom. Every page has its own address, so it can be linked to, reloaded,
and left with Back.

| Area      | Page             | Address          | Shows                                                                                                                                                                                                                                                                                                                                              |
| --------- | ---------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Now       | Now              | `#/`             | One sentence on how things stand, then the tokens each harness has used, what is waiting on a person, the runs working now, every run going now in every checkout of this repository and of each application on the list (where it is, how far it has got, whether it waits on a person and in which folder to act), and how the latest runs ended |
| Work      | This repository  | `#/work`         | This repository checkout by checkout: the branch each is on and the run going on in it                                                                                                                                                                                                                                                             |
|           | Architecture     | `#/architecture` | What the application is made of, one part at a time: see below                                                                                                                                                                                                                                                                                     |
|           | All applications | `#/apps`         | Every repository on your list, each with one sentence on how its work stands and the items under way in it                                                                                                                                                                                                                                         |
|           | Who is working   | `#/fleet`        | Every session heard from in the last day, across every repository on your list: its harness, the run it was on, when it was last heard from, what it used. A tab only once a session has been heard from                                                                                                                                           |
|           | Sandbox          | `#/sandbox`      | The containers the sandbox started: which are running, the memory and processor each uses now, its size on disk, and what the sandbox keeps on disk. Buttons stop a container, free memory, and clean up old runs. A tab only once the sandbox holds something                                                                                     |
| Runs      | Runs             | `#/runs`         | Every run, sortable, narrowed by state, workflow and search                                                                                                                                                                                                                                                                                        |
|           | A run            | `#/runs/<id>`    | One run told from start to finish: see below                                                                                                                                                                                                                                                                                                       |
|           | Teaching         | `#/teach`        | A run that teaches a student model. A tab only once a run has taught                                                                                                                                                                                                                                                                               |
|           | Agents           | `#/agents`       | What agents said to each other. A tab only once one has spoken, or a hub is listening                                                                                                                                                                                                                                                              |
| Workflows | Workflows        | `#/workflows`    | Every workflow the project defines, and one of them in full                                                                                                                                                                                                                                                                                        |
| Record    | Decisions        | `#/decisions`    | Every question an agent raised, narrowed by how it was answered                                                                                                                                                                                                                                                                                    |
|           | Prompts          | `#/prompts`      | Everything typed into a harness                                                                                                                                                                                                                                                                                                                    |
|           | Activity         | `#/activity`     | What happened, as sentences, each opening to the fields recorded. Tool calls, narrowed by where they came from, or to the failures                                                                                                                                                                                                                 |
|           | Token use        | `#/usage`        | Tokens: in total, by workflow, by run, and reading by reading. A tab only once there is a reading                                                                                                                                                                                                                                                  |
| (column)  | Docs             | `#/docs`         | The guide: setup, how to use it, terminology, every command, how-to guides, custom loop examples, security and sandboxes, common questions                                                                                                                                                                                                         |

A page with nothing on it yet has no tab: nothing is in the navigation only
to be there. The page a person is on always has its tab.

| Width                  | Page                    | Shows                                                                                                                                                                                                                |
| ---------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Everything you work on | Applications (`#/apps`) | Each repository on your list: how its work stands in a sentence, and one line per item under way (a bug, a feature) with its branch                                                                                  |
| One repository         | Work (`#/work`)         | Each of its checkouts (git worktrees): its branch, the run going on there, how many files are changed and not committed, and, with [Worktrunk](https://worktrunk.dev) installed, its pull request, checks and marker |
| One piece of work      | A run (`#/runs/<id>`)   | The run, told from start to finish                                                                                                                                                                                   |

lilcaddie keeps its record inside a working copy (`.lilcaddie/state/`), so each
checkout has its own. `src/work.ts` reads them side by side.

**Your list of applications** is yours, kept outside every repository in
`~/.lilcaddie/applications.json` (`LILCADDIE_APPLICATIONS` moves it):

```sh
lilcaddie view --add <path to a repository>      # put a repository on the list
lilcaddie view --forget <path to a repository>   # take it off; its record is untouched
```

**Looking at another checkout.** An address with `?w=<id>` before the `#`
shows that checkout instead of the one the viewer was started in: every page
then reads its record, and a strip across the top says so. The id is worked
out from the checkout's path and looked up among the checkouts git lists for
the repository the viewer was started in and for those on the list. For
requests that only read, the folder found is kept for five minutes
(`CHECKOUT_KEPT_MS` in `src/server.ts`) while it exists. A button looks it up
afresh, and an id that was not found is not kept. The viewer reads nowhere
else, and never searches the disk for projects.

**What is read across checkouts is read in three threads of its own.** Asking
git about every checkout and opening every record takes a second or more. So
`src/server.ts` starts three threads (`src/wide_reads.ts`), and each reads one
thing at a time:

| Thread     | Reads                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- |
| `reads`    | The views `/api/work`, `/api/applications`, `/api/usage` and `/api/fleet`. `/api/live` is made from the applications   |
| `lookups`  | The folder of the checkout an address names. A page that names a checkout waits neither for a view nor for the listing |
| `listings` | The list of checkouts watched for changes, in the background                                                           |

Everything else is answered on the main thread. Each read has a limit:

| Read                                                     | Refused after | Counted from                                       |
| -------------------------------------------------------- | ------------- | -------------------------------------------------- |
| A view                                                   | 120 seconds   | When it begins, so waiting its turn does not count |
| Finding a checkout, and the background list of checkouts | 20 seconds    | When it is asked for, so waiting its turn counts   |

A read that is refused is refused alone. If it had begun, its thread is
stopped, and those queued behind it are read by the next thread. Where a thread
dies, those queued behind the read are also read by the next one. That is done
once: a read that waited while two threads died is refused. Where a thread
cannot be started, all that wait are refused.

To find a checkout, git is asked about one application after another, and none
after the one that has it. Each may take 5 seconds (`LISTING_LIMIT_MS` in
`src/work.ts`), within the 20 seconds of the whole look-up. Where git takes
longer, only the folder on the list is looked at for that application, so that
it does not keep the checkouts of the others from opening.

**Which checkouts are watched.** At most 50 checkouts that have a record are
watched for changes (`MAX_WATCHED_CHECKOUTS` in `src/wide_reads.ts`), each
repository and each checkout counted once. The `listings` thread names every
checkout it finds, with a record and without one, up to 1,000 of each
(`MAX_LISTED_CHECKOUTS`). The server chooses the 50 from that:

- **At a listing** (`mergedListing`), those watched before come first, in their
  order, as long as they are still listed. The others follow as they were listed,
  while there is room. So none loses its place to one that is merely listed ahead
  of it.
- **Between listings** (`withArrivals`), every listed checkout without a record is
  looked at, only for whether it has one now. One that has got it takes a place at
  the end, and where all 50 are taken the last of those watched gives way. It
  keeps that place at the next listing.
- **While git gives no answer for a repository**, every checkout that was listed
  before and is not listed now is kept, whichever repository it is of, since a
  checkout does not say which that is. One that was removed can therefore stay
  until every repository has answered.

While a page is open:

- the newest event of each one watched is looked at every 3 seconds, and at once after a new
  list arrived;
- the list is made again every 9 seconds, and as soon as git's own folder of
  worktrees shows that one was added or removed, which is looked at every second;
- after a listing that failed, or in which git did not answer for a repository in
  time, the next one waits at least 5 seconds. What was listed before stays
  watched.

The first look after a page opened tells every page of one change, since a page
may have read a checkout before it.

An answer is kept for eight seconds (`CHECKOUTS_FRESH_MS` in `src/server.ts`),
or until a record changes, and requests that arrive during a read share it.

The page asks for six things in turn, apart from the rest and never twice at a
time (`src/web/client.ts`): the last day's report, which the main thread reads,
then `live`, `work`, `applications`, `usage` and `fleet`. It gives up on one
after 150 seconds. That must stay longer than the server's 120, so that the
server's own reason for a late view arrives first. The page's 150 seconds
include the wait for a turn and the server's 120 do not, so after a long wait
the page can still give up first.

**Build the viewer before its tests.** A thread needs compiled JavaScript, so
a viewer run from source, as the tests run it, starts the built
`dist/wide_reads_worker.js`. After a change to what the threads read, run
`pnpm --filter @lilcaddie/viewer build` first, or the tests judge the code of
the last build.

Not handled yet: in the sandbox, questions about a checkout other than the
sandbox's own go to the host's git about the runner's repository, so the
Work page there lists only that one correctly.

### Words before terms

Every page leads with ordinary words and keeps lilcaddie's own terms a hover
or a click away. `src/web/plain.ts` is where that is done, and the one place
to change it:

| What the engine says                   | What the page says                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| A status: `escalated`                  | "Waiting on you"                                                                       |
| A gate: `command: pnpm verify exits 0` | "The command "pnpm verify" runs without an error" (the gate as written is the tooltip) |
| A goal of several sentences            | A short title: the goal up to its first colon or full stop                             |
| A timestamp                            | "Today 14:42", "Yesterday 10:59", then a date, against the server's clock              |

**What the words mean**, in the bar at the top of every page, opens a short
glossary: workflow, run, phase, check, evidence, decision, the record. The
words are the guide's (`src/docs/sections/terms.ts`), whose Terminology
section has every other term.

Wherever a page asks a person to do something, it shows the command the same
way, as a terminal line with a Copy button (`CommandLine` in `src/web/kit.tsx`). What a
button does not cover is given as a command to copy.

### Home (`#/`)

Five things and nothing else, under a sentence that says how things stand
("Nothing needs you, and 1 run is working."):

| Part                        | Shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subscription: used and left | A widget for each limit a harness reports (the 5-hour and weekly limits of Claude Code and of Codex): the share left and used, when it starts again, and a burn-down since it began with where the pace so far leads, with a table behind each. The figures are the harness's own, in percent. Claude Code tells them only to its status line: `lilcaddie statusline` keeps them (`readLimits` in core), and until a person runs `lilcaddie statusline install` the part says how to turn it on. Codex writes them in its session files, which `src/transcripts.ts` reads; that has not been tried on a real Codex session |
| Tokens used                 | A widget for each harness with tokens in the last seven days: its total, the last hour, the hourly average, and the span as bars (24 hours, or 7 days), all drawn to one scale, with a table behind each. Those of Claude Code, Codex and Gemini CLI are counted from every session file each keeps on this machine (`src/transcripts.ts`), hooks or no hooks; only Claude Code's files have been read for real, the other two from lines written to match their source. Another harness's come from the readings in the records of the applications on the person's list (`src/usage.ts`, `/api/usage`)                   |
| Waiting on you              | Only when something is: each question, held run or run that did not finish, with why, and the command that settles it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Working now                 | Each run an agent is working on, as a card: its title, the phase it is in, when it started                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| How the latest runs ended   | The last six runs that ended, as cards that lead with how each came out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Architecture (`#/architecture/<part>`)

One part of the application: the whole of it where the address names none,
or a package, a module, a file or a feature, such as
`#/architecture/module%3Asrc%2Fstore`. The view is the engine's
(`architectureOf`), the same one an agent is given by `map_part`; the page
adds only where the cards and lines go (`src/web/architecture_layout.ts`) and
words.

| Part of the page           | Shows                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The diagram                | At most 40 parts with an arrow to each part they import from, and under it the lists of every part and connection. A part opens when it is chosen                   |
| How it works, step by step | The approved walkthrough. Choosing a step shows its part on the diagram                                                                                             |
| What it is                 | The approved explanation. Where there is none, the command that proposes one: `lilcaddie map propose explanation <part> --text "<what it is for>"`                  |
| What it does               | The approved features, on the application's page                                                                                                                    |
| How it is built            | The eight topics, on the application's page                                                                                                                         |
| Where to improve it        | The advice, each with its measurement and what to do, which checks found nothing, and which were not judged because something could not be read or followed         |
| Rules                      | On the application's page every rule with its state; on another part's page the rules broken in its files. Then the command that checks them: `lilcaddie map check` |

**How a level is drawn.** `layOut` answers with a place for each card and the
points of each line. A line runs from edge to edge and behind no other card. A
level is at most 1,400 pixels wide, so a wide row of cards is wrapped into
several. That holds for text of 16 pixels: the cards, the gaps and that width
all grow and shrink with the page's own text, which `src/web/app.css` sets to
16 pixels, and to 15 in a window at least 1,024 pixels wide, in a browser whose
text size nobody changed (see [Text sizes](#text-sizes)). A level opens whole
where its names can be read at that size, else at its top at the smallest size
at which they can. That size follows the page's text: the larger the text, the
smaller the scale, so that a name is as large on the screen as before
and a card does not outgrow the window. A card with its margins always fits the
width of the frame, even where its words then come out smaller. **Show the whole
level** shows all of it, lines included. A
line is chosen with the mouse. **Every connection, as a list** says the same
for a keyboard or a screen reader.

Above 120 connections (`MOST_GIVEN_WHOLE`) dagre, which works out the rows, is
given only the connections that no chain of others implies. Every connection
is still drawn. On the machine it was measured on, 40 parts with 1,000
connections took about 15 ms this way and about 3 seconds without. The price
is that lines going the same way through one gap lie on top of each other.

A part that cannot be read leaves the page as it is: what went wrong stands
below it, with **Try again**.

Each statement is marked **Measured** or **Written**. The text of a proposal
nobody has approved is not sent to the page, only how many wait. The page
runs nothing and does not index the source: it says when that was last done
and gives the command.

### A run (`#/runs/<id>`)

The one place a run's story is told, top to bottom:

| Part                   | Shows                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heading                | A short title, one sentence on how it stands, and, when it waits on a person, the commands that continue or end it. The goal in full opens beneath                                                                                                                                                                                                                                                                         |
| What it produced       | The outputs the run wrote down and the report it rendered, read from the checks that asked for them                                                                                                                                                                                                                                                                                                                        |
| System design          | Shown when the run's folder holds a `design.md`, which the `feature` flow writes in its architecture phase and brings up to what was built in its final audit: the document laid out, with each Mermaid block drawn as a diagram in the page's own colours (`src/web/diagram.tsx`). A diagram that cannot be drawn is shown as written, with what Mermaid said                                                             |
| The documents it wrote | Shown when the run has any: the reports lilcaddie rendered from the record, then the text files in the run's folder (`docs/<area>/<slug>/`, where a custom gate of the workflow names the area and the run's `slug` output names the folder). Each says who wrote it, its size and when it last changed. Picking one opens it in a reader: Markdown laid out (`src/web/markdown.ts`), or as written; other text as written |
| What it looked like    | Shown when the run recorded screenshots or a visual review: each picture with what it shows and who vouches for it (lilcaddie opened it when a check ran, or the agent listed it), opening at full size; then the latest review's verdict and findings, most serious marked, with earlier reviews closed beneath. A picture deleted since is said to be gone                                                               |
| Step by step           | Each phase in order as a stop on one line: how it stands and how long it took, what the agent was asked to do, what had to be true to finish it and what each check found, what lilcaddie did each time the checks ran, the questions the agent raised there, and what a person typed during it                                                                                                                            |
| What it reached for    | Shown when the run recorded a call: the agent, its tools, and the files, documents and scripts they were used on, as a network. See below                                                                                                                                                                                                                                                                                  |
| The record             | Closed until opened: every ledger event and tool call of the run, as recorded                                                                                                                                                                                                                                                                                                                                              |
| Other runs             | The run before this one and the run after                                                                                                                                                                                                                                                                                                                                                                                  |

The words for an event are in `src/web/events.ts`, and what is worked out
for a run's story in `src/web/story.ts`; add a new event kind's sentence in
the first.

**What it reached for** is drawn from the record, by `runGraph` in the
engine: each tool call of the run, the file or command its arguments name,
and the imports the code map holds among those files. The agent is in the
middle and its tools around it. While a run is working, each new call
travels as a pulse from the agent through the tool to what it reached, and
on, more faintly, along that file's imports; "Play it back" replays a run
from its first call, within half a minute however long it was. Pointing at
a node names it and says how often it was reached.

Where the code map holds no more than 600 files, the run is drawn on all
of it: every indexed file is a dim point, gathered with the others of its
part of the repository (`packages/core`, `apps/cli`) around the agent, and
joined by its imports. A file a call reaches lights up where it lies. A
larger code map is not drawn whole: only the files the run touched are
there, with what they import and what imports them.

It shows what an agent asked its tools for, not what a model computed. A
harness with no hooks installed records none of its own tools, so only
lilcaddie's are drawn. Of a command only the program and its subcommand are
named (`pnpm verify`), and nothing outside the repository is named at all.
Where the reader's system asks for less movement the picture is still
until "Show it moving" is pressed, and "Hold it still" stops it for anyone.
While it is off the screen or paused it asks the browser for no frames. It is drawn on a canvas by
`src/web/run_graph_stage.ts`, with a layout of its own and no library, and
nothing of React's; `src/web/run_graph.tsx` is the part of the run's page
it is shown in. What is said about a call, and the pace of a replay, are in
`src/web/run_graph_scene.ts`.

The project's web page shows the same picture, playing back a run that is
made up and says so. `src/web/site_graph.ts` holds that run and draws it
with the same stage; `scripts/site_graph.mjs` bundles the two into
`site/run-graph.js`, which is committed because `site/` is published with
no build step. `pnpm --filter @lilcaddie/viewer docs:site` writes it, after a
build, and `src/web/site_graph.test.ts` fails when it was not run after the
drawing code changed.

### Workflows (`#/workflows/<name>`)

What the project defines, not what has run. Two panes:

| Pane  | Shows                                                                                                                                                                                                                                                       |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left  | Every workflow the project defines, run or not, grouped by how its latest run stands. Five counters double as the filter; the search looks at names, descriptions, goals, run ids and phase names                                                           |
| Right | The selected workflow as it is written: what it is for, the command that starts a run of it, its phases in order with what each asks and what each checks, and every run made of it. Nothing has to be clicked to read a phase; a run opens on its own page |

An address that names a run here (`#/workflows/<name>/<run>`), as links
written before runs had their own page do, goes on to `#/runs/<run>`.

### Activity (`#/activity`)

What happened is gathered by day and, within a day, by run: one line per
group until opened, the newest open to begin with. Each event is a sentence
that opens to exactly what was recorded. The filters are named for what an
event is about ("Checks", "Notes kept"), and lilcaddie's own upkeep is left
out until asked for.

**Decisions** are the questions an agent raised with `decision_record`: what
it asked, the answers it considered, the one it chose and why. Each says how
it was settled — answered autonomously, waiting for you (with the command
that settles it), approved or rejected. **Prompts** are what was typed into
the harness, and **tokens** how much each turn used; both are recorded by
lilcaddie's hooks, so a run made without them shows neither.

### Agents (`#/agents/<name>`)

What agents have said to each other through lilcaddie's hub, read from the
newest 300 `agent.message` events in the ledger.

| Card                   | Shows                                                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who is talking to whom | Each agent on a ring, one line between any two that exchanged messages, an arrowhead for each direction used and the count each way. The newest message's line moves |
| Agents                 | Each agent's name, how many messages it sent and received, and when it was last heard                                                                                |
| Tasks handed over      | Messages that name the same task: who sent the first, who it was for, and whether that agent has sent anything back about it                                         |
| Messages               | The messages, newest first; selecting an agent or a task narrows them                                                                                                |

A notice at the top says whether a hub is running and how many are
listening. "Answered" means the agent a task was handed to has replied
about it. It does not mean the work is done: only a gate says that.

The page is as live as the rest: a message is a ledger event, so the stream
that tells the page to read again tells it of each one. That stream checks
the ledger once a second; the page does not subscribe to the hub itself.

### Teach (`#/teach/<run>`)

One run of the `teach` flow as a dashboard: a cheaper student model being
taught to match a stronger teacher. With no run named, the newest one.

| Part                           | Shows                                                                                                                                                                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Four figures                   | The student's score less the teacher's, marked met or behind; the student's score and what it needed; the teacher's score; the student's score on the held-out tasks                                                                                                                |
| Score by measurement           | The student's score every time lilcaddie measured it, as a line, against two level lines: the teacher's score and what the student needed. A filled point met the bar, a hollow one did not. Pointing at a measurement shows its figures; the table under the chart has all of them |
| Assessment by task             | Each task of the benchmark: the teacher's score, the student's, a small line of the student's score at each measurement against the teacher's level, and whether the student met it or is behind and by how much. A held-out task shows the teacher's score only                    |
| Lessons                        | `lessons.md`: what was learned each round                                                                                                                                                                                                                                           |
| Instructions: before and after | The instruction file as it is now against how it was before the teaching: lines removed and added, with unchanged stretches folded. A marker says whether the file on disk is the one the student was last measured with, or has been edited since                                  |

The measurements are what the measuring gate recorded each time it was
judged, read from the store. The rest is read from the files the benchmark
gates write in the run's folder, `docs/teach/<slug>/`. The page computes
nothing but the layout.

### Docs (`#/docs/<section>/<topic>`)

lilcaddie's guide, read in the viewer: one section at a time, its topics as
cards, a search across every topic, and an address for each topic. What it
says is not in the page. It is data in `src/docs/sections/`, one file per
section, in a small model (`src/docs/model.ts`): text, notes, code, lists
and tables, with three marks (code, strong, link). Two things draw it:

| Drawn by                | Where                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `src/web/docs_page.tsx` | The viewer's Docs page                                                                    |
| `src/docs/site.ts`      | `site/docs.html`, the project's web page, as static HTML with no script needed to read it |

After changing the guide, write the web page again; a test fails until you do:

```sh
pnpm --filter @lilcaddie/viewer build
pnpm --filter @lilcaddie/viewer docs:site
```

What keeps the guide true: every whole loop and route file it shows is
parsed by the engine's own schema (`src/docs/docs.test.ts`), every link
inside it must lead to a topic that exists, and a test in `apps/cli` fails
when its command reference and `lilcaddie help` disagree.

### Narrow screens

Every page is laid out for a phone first and gains columns as there is
room. Below 1024px the navigation is a menu that slides over the page; a
wide table becomes a list of cards; two panes become one above the other.

### Keyboard

| Key               | Does                                                                                                                                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Ctrl K` / `⌘K`   | Opens the palette: type to jump to any workflow, run or topic of the guide                                                                                                                                                                                                   |
| `G` then a letter | Goes to a page: `E` all applications, `I` this repository, `C` architecture, `F` who is working, `S` sandbox, `H` home, `R` runs, `T` teach, `M` agents (their messages), `W` workflows, `D` decisions, `P` prompts, `A` activity, `U` token use, `Y` the last day, `O` docs |
| `/`               | Focuses the search (workflows page)                                                                                                                                                                                                                                          |
| `J` `K`           | Moves down and up the workflows                                                                                                                                                                                                                                              |
| `Esc`             | Closes the palette or the opened phase                                                                                                                                                                                                                                       |

The button at the foot of the navigation switches between the light and dark
themes; with no choice made, the page follows the system.

## How it stays live

```
page ── GET /api/state ─────────► server ── openProject ─► store
     ── GET /api/runs/<id> ─────►        ◄─ close ───────
     ── GET /api/records ───────►
     ── GET /api/teach ─────────►
     ── GET /api/agents ────────►
     ── GET /api/architecture ──►
     ── GET /api/live ──────────► server ── one at a time ─► thread ─► the
     ── GET /api/work ──────────►                            records and git
     ── GET /api/applications ──►                            of every checkout
     ── GET /api/usage ─────────►
     ── GET /api/fleet ─────────►
     ── GET /api/changes (stream)
                                  every second, while a page is watching:
                                  has the newest ledger event's number grown?
     ◄─ event: change ──────────  yes → say so
page reads state again
```

Everything that changes a project appends a ledger event, so one number —
the newest event's — is enough to know that something happened. The server
opens the project for each answer and closes it again, like the MCP server:
it never holds the store between requests.

Each open tab holds one connection, the stream of changes, for as long as it is
open, also while it is hidden. Browsers allow six connections to one address,
so with six tabs open there is none left for a page to ask with, and every
request waits until a tab is closed.

A browser opens a stream that broke off again by itself, but not one that the
server refused. The page opens that one again after 5 seconds, as often as it
takes. A stream does not say why it was refused, so the page also asks for the
state, once until a stream opens again, and shows the reason that answer gives.
The views across checkouts are read once the stream opens; where it has
not opened within 5 seconds, they are read once without it.

## Why it is safe to leave running

- It listens on `127.0.0.1` unless `--listen` names another address.
- It answers `GET`, and `POST` only on `/api/act`, `/api/sandbox/plan` and
  `/api/sandbox/act`.
- It refuses a request whose `Host` header is not `127.0.0.1` or `localhost`
  at its port,
  which is what stops a web page elsewhere from reading it by pointing a name
  of its own at your machine.
- Whatever path is asked for, it serves only the page's own files: the
  page, its script, its stylesheet, its typefaces, and the script that
  draws diagrams (`/diagrams.js`: Mermaid, bundled apart because it is
  several megabytes, and asked for only when a document holds a diagram).
  Mermaid is run at its `strict` security level, and its drawing is put on
  the page as SVG, never as HTML.
- For a run's page it also sends the screenshots that run recorded
  (`src/visuals.ts`): an image is sent only when the run's record names it,
  it has an image's extension and an image's first bytes, it is inside the
  repository as the file system has it, and it is no larger than 15 MB.
- For a run's page it also sends the text of that run's documents
  (`src/documents.ts`): a document is sent only when lilcaddie's record says
  the run rendered it, or it is a text file by its extension, not hidden,
  at most three folders deep in the run's own folder; and then only when it
  is inside the repository as the file system has it, holds no zero byte,
  and is no larger than 512 kB. A link in a document opens only when it is
  a web address.
- For the Teach page it also reads a teach run's records, and the
  instruction file that run's benchmark names, to show what changed in it.
  Both paths come from what a run recorded, so each is checked to be
  inside the repository before it is opened, and a file over 1 MB is not
  read.

## The components and the theme

The pages are built from [shadcn/ui](https://ui.shadcn.com) components, in
its Base UI edition. shadcn/ui is not a package: its source is copied into
the project, so `src/web/ui/` holds the components used here, ported to this
repository's rules (named function exports, read-only props, variant lists
as `as const` tuples, `cx` for class names) on
[Base UI](https://base-ui.com) and styled with Tailwind CSS. The icons are
[Lucide](https://lucide.dev)'s, from the `lucide-react` package.

shadcn/ui is under the MIT licence, and its text is beside the copied source
in `src/web/ui/LICENSE-shadcn-ui.txt` and beside the built page. Base UI is
under the MIT licence too. Lucide is under the ISC licence. None of them asks
for more than keeping its notice.

Only files in `src/web/ui/` import `@base-ui/react` or
`class-variance-authority`; a page takes its controls from
`src/web/ui/index.ts` and its icons from `lucide-react`. To add another
component, copy its source from https://ui.shadcn.com/docs/components (the
Base UI edition) into `src/web/ui/`, port it to the rules above by hand, and
export it from `index.ts`. The shadcn command-line tool is not used: what it
writes does not pass this repository's lint.

They are drawn in lilcaddie's theme, not shadcn/ui's. `src/web/theme.css`
gives shadcn/ui's colour names (`bg-background`, `text-foreground`,
`bg-card`, `text-muted-foreground`, `bg-primary`, `border-border`,
`text-destructive`, `ring-ring` …) a value made from lilcaddie's palette, so
nothing in it is a colour of its own, and light and dark both follow. Two
things differ from shadcn/ui's own list. Its `accent` name is not defined,
because `accent` is already the palette's brand colour here. And a few names
are lilcaddie's own: the palette's (`bg-paper`, `text-proceed`,
`text-caution`, `bg-rule`, `text-unlit` …) and a stronger shade of five of
them for text on a tint (`text-accent-strong`, `text-proceed-strong`,
`text-caution-strong`, `text-danger-strong`, `text-soft-strong`). A page
uses only these names: never a hex value, never one of Tailwind's stock
palettes.

The page's colours are not in its stylesheet. They are defined once, in
`@lilcaddie/shared` (`theme.ts`), with what each one means; the command line
colours its output from the same values. `scripts/bundle_web.mjs` writes them
into the stylesheet as custom properties. To change a colour, change it there.

### Text sizes

The page's text is a share of the size the browser is set to: 100%, and 93.75%
in a window at least 1,024 pixels wide (`src/web/app.css`). In a browser nobody
changed that is 16 and 15 pixels. Every size on a page is given in `rem`, which
follows it, so a person who sets larger text gets it everywhere. A test fails
where a page's class sets text in pixels. The names drawn on the picture of what
a run reached for (`src/web/run_graph_stage.ts`) are on a canvas, which knows no
`rem`: their size is worked out from the size of the page's text.

## Building and changing it

`pnpm build` compiles `src/`, has Tailwind compile `src/web/app.css` (reading
the classes the page's source uses) into `.tailwind/`, and bundles
`src/web/` into `web/` with esbuild:
`index.html`, `app.js`, `app.css`, and the typefaces in `fonts/`. The CLI's own bundle copies `web/` to
`dist/viewer/`, where the bundled server looks.

To work on the page: `node scripts/bundle_web.mjs --watch` in one terminal,
`lilcaddie view` in another, and reload.

React, React Flow, Base UI, Tailwind and their types are
development dependencies: they are in
the bundle, not installed with lilcaddie.

`src/web/*.tsx` has one reviewed lint exception, in `oxlint.config.ts`: React
requires a component's name to start with a capital, so functions there may
be PascalCase.
