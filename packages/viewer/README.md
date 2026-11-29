# @looprig/viewer

A local web page that shows a project's workflows, live: which are running,
where each run is, how its gates came out, and what it recorded and called.

```sh
looprig view            # opens http://127.0.0.1:4747/ in your browser
looprig view --port 0   # any free port
looprig view --no-open  # print the address only
```

It is for watching. Nothing can be changed through it: approving, rejecting
and aborting stay with the commands a person types.

| Module            | Holds                                                                      |
| ----------------- | -------------------------------------------------------------------------- |
| `src/api.ts`      | The shapes the server sends, as zod schemas the page parses with           |
| `src/snapshot.ts` | Building those shapes from an engine                                       |
| `src/teach.ts`    | Building what the Teach page shows, from the store and a teach run's files |
| `src/diff.ts`     | A line-by-line comparison of two texts                                     |
| `src/server.ts`   | `startViewer`: the HTTP server                                             |
| `src/index.ts`    | The package's exports                                                      |
| `src/web/`        | The page: React, with React Flow for the diagram                           |

## What it shows

The navigation down the left follows the questions a person opens the viewer
with: does anything need me and what is moving (Now), what does the project
define (Definitions), and what exactly was recorded (Audit). Every page has
its own address, so it can be linked to, reloaded, and left with Back.

| Group       | Page      | Address       | Shows                                                                                                                                                                                |
| ----------- | --------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Now         | Home      | `#/`          | One sentence on how things stand, then what is waiting on a person, the runs working now, and recent runs with how each ended                                                        |
|             | Runs      | `#/runs`      | Every run, sortable, narrowed by state, workflow and search                                                                                                                          |
|             | A run     | `#/runs/<id>` | One run told from start to finish: see below                                                                                                                                         |
|             | Teach     | `#/teach`     | A run that teaches a student model                                                                                                                                                   |
|             | Agents    | `#/agents`    | What agents said to each other: who is talking to whom, the tasks handed over, the messages                                                                                          |
| Definitions | Workflows | `#/workflows` | Every workflow the project defines, and one of them in full                                                                                                                          |
| Audit       | Decisions | `#/decisions` | Every question an agent raised, narrowed by how it was answered                                                                                                                      |
|             | Prompts   | `#/prompts`   | Everything typed into a harness                                                                                                                                                      |
|             | Activity  | `#/activity`  | What happened, as sentences, each opening to the fields recorded; looprig's own upkeep is left out until asked for. Tool calls, narrowed by where they came from, or to the failures |
|             | Usage     | `#/usage`     | Tokens: in total, by workflow, by run, and reading by reading. Listed only once there is a reading                                                                                   |

`#/inbox` still answers, with the same list Home shows under "Waiting on
you"; the count beside Home is that list's length.

The Audit pages read `/api/records`: the same records a run's own page
shows, across every run, newest first, each linked to the run it came from.

### Home (`#/`)

It opens with a sentence, not a title: "Nothing needs you, and 1 run is
working." Below it, in order: what is waiting on a person (shown only when
something is), the runs working now, recent runs sorted by any column, the
latest events in words, the workflows, and two or three figures. A figure
nobody measured is left off: token use appears once there is a reading.

### A run (`#/runs/<id>`)

The one place a run's story is told, top to bottom:

| Part           | Shows                                                                                                                                                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heading        | What the run set out to do, one sentence on how it stands, and, when it waits on a person, the command that lets it continue                                                                                                                                                                       |
| Phase by phase | Each phase in order as a stop on one line: how it stands and how long it took, what the agent was asked to do, what had to be true to leave it and what each gate said, what looprig did each time the gates were checked, the questions the agent raised there, and what a person typed during it |
| The record     | Closed until opened: every ledger event and tool call of the run, as recorded, behind the same tabs the workflow page has                                                                                                                                                                          |

The words for an event are in `src/web/events.ts`, and what is worked out
for a run's story in `src/web/story.ts`; add a new event kind's sentence in
the first.

### Workflows (`#/workflows/<name>/<run>`)

Three panes:

| Pane   | Shows                                                                                                                                                                                                                                                                                           |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left   | Every workflow the project defines, run or not, grouped by how it stands. Five counters double as the filter; the search looks at names, descriptions, goals, run ids and phase names.                                                                                                          |
| Middle | The selected workflow as a column of cards: its run at a glance; a timeline with the phases it was in, the tokens each turn used, when prompts and decisions happened, and where the cursor is now; its phases as a React Flow diagram; and four tabs — Decisions, Prompts, Ledger, Tool calls. |
| Right  | One phase, opened by selecting it in the diagram: its instructions, what each gate said, and what happens if it keeps failing.                                                                                                                                                                  |

**Decisions** are the questions an agent raised with `decision_record`: what
it asked, the answers it considered, the one it chose and why. Each says how
it was settled — answered autonomously, waiting for you (with the command
that settles it), approved or rejected. **Prompts** are what was typed into
the harness, and **tokens** how much each turn used; both are recorded by
looprig's hooks, so a run made without them shows neither.

### Agents (`#/agents/<name>`)

What agents have said to each other through looprig's hub, read from the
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

| Part                           | Shows                                                                                                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Four figures                   | The student's score less the teacher's, marked met or behind; the student's score and what it needed; the teacher's score; the student's score on the held-out tasks                                                                                                              |
| Score by measurement           | The student's score every time looprig measured it, as a line, against two level lines: the teacher's score and what the student needed. A filled point met the bar, a hollow one did not. Pointing at a measurement shows its figures; the table under the chart has all of them |
| Assessment by task             | Each task of the benchmark: the teacher's score, the student's, a small line of the student's score at each measurement against the teacher's level, and whether the student met it or is behind and by how much. A held-out task shows the teacher's score only                  |
| Lessons                        | `lessons.md`: what was learned each round                                                                                                                                                                                                                                         |
| Instructions: before and after | The instruction file as it is now against how it was before the teaching: lines removed and added, with unchanged stretches folded. A marker says whether the file on disk is the one the student was last measured with, or has been edited since                                |

The measurements are what the measuring gate recorded each time it was
judged, read from the store. The rest is read from the files the benchmark
gates write in the run's folder, `docs/teach/<slug>/`. The page computes
nothing but the layout.

### Keyboard

| Key               | Does                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `Ctrl K` / `⌘K`   | Opens the palette: type to jump to any workflow or run                                                                                         |
| `G` then a letter | Goes to a page: `H` home, `R` runs, `T` teach, `M` agents (their messages), `W` workflows, `D` decisions, `P` prompts, `A` activity, `U` usage |
| `/`               | Focuses the search (workflows page)                                                                                                            |
| `J` `K`           | Moves down and up the workflows                                                                                                                |
| `Esc`             | Closes the palette or the opened phase                                                                                                         |

The button at the foot of the navigation switches between the light and dark
themes; with no choice made, the page follows the system.

## How it stays live

```
page ── GET /api/state ─────────► server ── openProject ─► store
     ── GET /api/runs/<id> ─────►        ◄─ close ───────
     ── GET /api/records ───────►
     ── GET /api/teach ─────────►
     ── GET /api/agents ────────►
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

## Why it is safe to leave running

- It listens on `127.0.0.1` only.
- It answers `GET` and nothing else.
- It refuses a request whose `Host` header is not `127.0.0.1` or `localhost`
  at its port,
  which is what stops a web page elsewhere from reading it by pointing a name
  of its own at your machine.
- Whatever path is asked for, it serves only the page's own files: the
  page, its script, its stylesheet and its typefaces.
- For the Teach page it also reads a teach run's records, and the
  instruction file that run's benchmark names, to show what changed in it.
  Both paths come from what a run recorded, so each is checked to be
  inside the repository before it is opened, and a file over 1 MB is not
  read.

## The theme

The page's colours are not in its stylesheet. They are defined once, in
`@looprig/shared` (`theme.ts`), with what each one means; the command line
colours its output from the same values. `scripts/bundle_web.mjs` writes them
into the stylesheet as custom properties. To change a colour, change it there.

## Building and changing it

`pnpm build` compiles `src/` and bundles `src/web/` into `web/` with esbuild:
`index.html`, `app.js`, `app.css`, and the typefaces in `fonts/`. The CLI's own bundle copies `web/` to
`dist/viewer/`, where the bundled server looks.

To work on the page: `node scripts/bundle_web.mjs --watch` in one terminal,
`looprig view` in another, and reload.

React, React Flow and their types are development dependencies: they are in
the bundle, not installed with looprig.

`src/web/*.tsx` has one reviewed lint exception, in `eslint.config.js`: React
requires a component's name to start with a capital, so functions there may
be PascalCase.
