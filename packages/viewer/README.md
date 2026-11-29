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

| Module            | Holds                                                            |
| ----------------- | ---------------------------------------------------------------- |
| `src/api.ts`      | The shapes the server sends, as zod schemas the page parses with |
| `src/snapshot.ts` | Building those shapes from an engine                             |
| `src/server.ts`   | `startViewer`: the HTTP server                                   |
| `src/index.ts`    | The package's exports                                            |
| `src/web/`        | The page: React, with React Flow for the diagram                 |

## What it shows

The navigation down the left is grouped by why a person opened the viewer.
Every page has its own address, so it can be linked to, reloaded, and left
with Back.

| Group   | Page      | Address       | Shows                                                                                                                                                                                           |
| ------- | --------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Act     | Inbox     | `#/inbox`     | What is waiting on a person, grouped by what to do about it: approve or reject a decision, unblock a run, look at a run that stopped. Each item gives the command, with a button that copies it |
| Monitor | Overview  | `#/`          | The project as widgets: how things stand, what needs attention, what is running, recent runs and activity, tokens by run, every workflow                                                        |
|         | Runs      | `#/runs`      | Every run, sortable, narrowed by state, workflow and search                                                                                                                                     |
|         | Usage     | `#/usage`     | Tokens: in total, by workflow, by run, and reading by reading                                                                                                                                   |
| Build   | Workflows | `#/workflows` | Every workflow the project defines, and one of them in full                                                                                                                                     |
| Records | Decisions | `#/decisions` | Every question an agent raised, narrowed by how it was answered                                                                                                                                 |
|         | Prompts   | `#/prompts`   | Everything typed into a harness                                                                                                                                                                 |
|         | Activity  | `#/activity`  | Ledger events, narrowed by what they are about; tool calls, narrowed by where they came from, or to the failures                                                                                |

The Records pages read `/api/records`: the same records a run's own tabs
show, across every run, newest first, each linked to the run it came from.

### Overview (`#/`)

Beside the heading: the orchestrator's cursor, its epoch and hops, and how
many events the ledger holds. Then six figures — running, needs you, stopped,
gate pass rate, tokens used, runs — of which the first three open the workflows page
filtered to that state, and Runs opens it unfiltered. The recent runs sort by any column.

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

### Keyboard

| Key               | Does                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Ctrl K` / `⌘K`   | Opens the palette: type to jump to any workflow or run                                                                |
| `G` then a letter | Goes to a page: `I` inbox, `O` overview, `R` runs, `U` usage, `W` workflows, `D` decisions, `P` prompts, `A` activity |
| `/`               | Focuses the search (workflows page)                                                                                   |
| `J` `K`           | Moves down and up the workflows                                                                                       |
| `Esc`             | Closes the palette or the opened phase                                                                                |

The button at the foot of the navigation switches between the light and dark
themes; with no choice made, the page follows the system.

## How it stays live

```
page ── GET /api/state ─────────► server ── openProject ─► store
     ── GET /api/runs/<id> ─────►        ◄─ close ───────
     ── GET /api/records ───────►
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
- It reads exactly three files from disk — the page, its script, its
  stylesheet — whatever path is asked for.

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
