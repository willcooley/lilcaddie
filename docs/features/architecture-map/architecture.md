# Architecture map — architecture

## Approach

One view, worked out in `packages/core`, answers both the page and an agent. A
new folder, `packages/core/src/architecture/`, holds pure functions: they take
the code map, the profile and the rules files, and return the level, the advice
and the rules of one part. The engine gathers their inputs, records what an
agent proposes and what a rule check found, and hands out the finished view.
The dashboard sends that view as JSON and draws it with the libraries it
already has, plus dagre for positions. The MCP server and the command line
print the same view as text. Nothing is kept twice: parts come from the index,
approved text from the decision that approved it, rule results from the last
check in the ledger.

## Components

- `packages/core/src/architecture/parts.ts` — names parts by id. New.
- `packages/core/src/architecture/graph.ts` — works out levels with their connections. New.
- `packages/core/src/architecture/advice.ts` — finds what to improve. New.
- `packages/core/src/architecture/topics.ts` — says what is measured on each of the eight topics. New.
- `packages/core/src/architecture/rules.ts` — reads the rules a project has written. New.
- `packages/core/src/architecture/rule_output.ts` — finds rule ids in a command's output. New.
- `packages/core/src/architecture/view.ts` — joins all of it for one part. New.
- `packages/core/src/architecture/describe.ts` — prints a view. New.
- `packages/core/src/engine/map_proposals.ts` — keeps proposals for a person to settle. New.
- `packages/core/src/engine/rule_check.ts` — runs the commands that enforce rules. New.
- `packages/core/src/engine/architecture.ts` — gathers a view's inputs from the store, the last judging of rule packs among them. New.
- `packages/core/src/engine/records.ts` — `settleDecision` gains a branch for the source `map`. Changed; it accepts every input it accepts today.
- `packages/core/src/engine/engine.ts`, `engine/wording.ts`, `store/schema.ts`, `store/ledger.ts`, `index.ts` — each gains entries. Changed.
- `apps/cli/src/commands/map.ts` — four commands: `map part`, `map check`, `map propose`, `map proposals`. Changed.
- `apps/mcp/src/server.ts` — three tools: `map_part`, `map_propose`, `map_check`. Changed.
- `packages/viewer/src/api.ts`, `server.ts` — the view's schema with its route. Changed.
- `packages/viewer/src/architecture.ts` — answers the route. New.
- `packages/viewer/src/web/architecture_layout.ts` — gives each part a position. New.
- `packages/viewer/src/web/architecture_diagram.tsx` — draws a level. New.
- `packages/viewer/src/web/architecture_panels.tsx` — shows the words beside the diagram. New.
- `packages/viewer/src/web/architecture_page.tsx` — composes the page. New.
- `packages/viewer/src/web/route.ts`, `client.ts`, `app.tsx` — the page's address, data and place in the navigation. Changed.

## File placement

- `packages/core/src/architecture/parts.ts` — used by: the engine, the viewer, both apps. Kind: source. Role: a part of the engine. Copies: `packages/core/src/codemap/languages.ts`, in a folder for one part of the product.
- `packages/core/src/architecture/graph.ts` — used by: the engine. Kind: source. Role: reads the index. Copies: `packages/core/src/codemap/codemap.ts`.
- `packages/core/src/architecture/advice.ts` — used by: the engine. Kind: source. Role: pure rules over a graph. Copies: `packages/core/src/standards/resolve.ts`.
- `packages/core/src/architecture/topics.ts` — used by: the engine. Kind: source. Role: pure facts over a profile. Copies: `packages/core/src/profile/app_context.ts`.
- `packages/core/src/architecture/rules.ts` — used by: the engine. Kind: source. Role: reads project files. Copies: `packages/core/src/standards/project.ts`.
- `packages/core/src/architecture/rule_output.ts` — used by: the engine. Kind: source. Role: parses a command's output. Copies: `packages/core/src/standards/grep.ts`.
- `packages/core/src/architecture/view.ts` — used by: the engine, the viewer. Kind: source. Role: the joined answer. Copies: `packages/core/src/profile/app_context.ts`.
- `packages/core/src/architecture/describe.ts` — used by: both apps. Kind: source. Role: text for a terminal or an agent. Copies: `packages/core/src/codemap/describe.ts`.
- `packages/core/src/architecture/README.md` — used by: people. Kind: document. Role: what the folder is for. Copies: `packages/core/src/codemap/README.md`.
- `packages/core/src/engine/map_proposals.ts` — used by: the engine. Kind: source. Role: a proposal that waits for a person. Copies: `packages/core/src/engine/retirement.ts`, beside it, since it needs `emit`.
- `packages/core/src/engine/rule_check.ts` — used by: the engine. Kind: source. Role: an operation with an `EngineContext`. Copies: `packages/core/src/engine/standards_preview.ts`.
- `packages/core/src/engine/architecture.ts` — used by: the engine. Kind: source. Role: an operation with an `EngineContext`. Copies: `packages/core/src/engine/standards.ts`, which stands before `standards/` in the same way.
- `packages/viewer/src/architecture.ts` — used by: `server.ts`. Kind: source. Role: one view's answer. Copies: `packages/viewer/src/fleet.ts`.
- `packages/viewer/src/web/architecture_layout.ts` — used by: the diagram. Kind: source. Role: pure positions for a drawing. Copies: `packages/viewer/src/web/run_graph_scene.ts`.
- `packages/viewer/src/web/architecture_diagram.tsx` — used by: the page. Kind: source. Role: a drawing. Copies: `packages/viewer/src/web/track.tsx`.
- `packages/viewer/src/web/architecture_panels.tsx` — used by: the page. Kind: source. Role: a page's sections. Copies: `packages/viewer/src/web/usage_widgets.tsx`.
- `packages/viewer/src/web/architecture_page.tsx` — used by: `app.tsx`. Kind: source. Role: a page. Copies: `packages/viewer/src/web/fleet_page.tsx`.

## Data flow

Opening a part:

1. The page reads its part from the address and requests `GET /api/architecture?part=…`.
2. `server.ts` decides who may ask, with the host and key checks every route has. Without the key the answer is 401 with no map data.
3. `parsePart` in `parts.ts` is the one place that checks the part's id: its kind, and at most 1,000 characters.
4. `engine.architectureOf` reads the index in one read of the store, so files and imports are of the same moment. The index holds at most 50,000 files. At most 40 parts are drawn, with the number left out. The text list holds every part of the level, so the index's limit is what bounds it.
5. File lengths are read from disk for the indexed files under the repository, each at most 1 MB, and kept in memory by content hash for the next request.
6. Rules files are read from the repository: at most 20 files of 512 KB each. Every rule in them is listed, so those limits are what bounds the rules; a file past either is named as not read. A path that leaves the repository is not followed. For rule packs, `lastStandardsJudging` reads the newest judging a standards gate made.
7. `architectureView` joins the level, the advice, the topics, the approved notes and the rule states. Text that waits for approval is not among its inputs, so it cannot reach the answer; only the number that waits is.
8. `lately` keeps an answer for 8 seconds, as for other views. The page parses it with the schema in `api.ts`, and draws it. Written text is shown as text, never as markup.

Asking as an agent: `map_part` first refreshes the index, as the other map
tools do, then takes steps 3 to 7. `describeArchitecture` cuts the text at a
whole entry, at 20,000 characters.

Checking the rules:

1. A person runs `lilcaddie map check`, or an agent calls `map_check`.
2. `checkRules` asks the engine whether the checkout is trusted. If not, it refuses before any command starts, and records nothing.
3. It brings the index up to date, so that the fingerprint is of the source as it is checked. It finds which kinds of command the rules name, and runs at most two: the project's own lint and typecheck commands, each with a time limit of 10 minutes and its output cut at 1 MB.
4. `brokenRules` is the one place that reads that output. It takes only ids of rules found in the rules files, and only files in the index.
5. One transaction adds the event `rules.checked`: the state of each rule, at most 1,000 places where one is broken, the commands with their exit codes, and a fingerprint of the indexed source. Two checks at once add two events; the newer counts.

Proposing and approving:

1. An agent calls `map_propose`. `proposeForMap` checks the kind, that the part or the rule exists, and 2,000 characters over all its text.
2. In one transaction it looks for a proposal waiting on the same subject, refuses a second, and otherwise adds the event with its decision row, holding the hashes of the files described.
3. A person runs `lilcaddie approve <id>`. The engine's `assertHuman` decides who may. `settleDecision` marks the decision in one transaction and stops there: nothing goes to memory.
4. `approvedNotes` reads the newest approved decision of each subject, at most 500, with its draft from the ledger. A file whose hash differs marks the note as possibly out of date.

## Decisions

- **D-1** Use OPT-2, `@dagrejs/dagre` 3.1.5, for positions. Why: widely used, MIT, small, and it lays out a graph with circles at once. The owner agreed on 2026-12-22. Reversible: yes, only `architecture_layout.ts` calls it.
- **D-2** Every level is a diagram of its own; opening a part replaces the one before. Why: it keeps to 40 parts, avoids dagre's fault with nested groups, and gives each part an address. Reversible: yes.
- **D-3** One view in core serves the page and agents. Why: AC-50 asks for the same answer, and two builders would drift. Reversible: yes.
- **D-4** Results of rule checks and proposals live in the ledger as a new event kind, `rules.checked`, and a new decision source, `map`, with no new table. Why: no migration, and events are what later sessions trust. Reversible: no. Events are never removed, so later versions must go on reading this form.
- **D-5** A rule is judged by a tool only where its own text names the kind of command, and is "met" only when that command ended without an error. Why: a green mark must not claim more than was checked. Reversible: yes.
- **D-6** The rule check runs lint and typecheck, not the tests. Why: tests rarely say which rule they hold, and can take many minutes. Such rules show as not checked. Reversible: yes.
- **D-7** Agents get three tools, `map_part`, `map_propose` and `map_check`. Why: one for each thing an agent does, beside the `map_` tools it knows. Reversible: no, once released: agents and scripts call them by name.
- **D-8** The dashboard does not refresh the index. It shows when the source was indexed and the command that refreshes it. Why: a page that is only looked at should not write to the record. Reversible: yes.
- **D-9** Approved text of the map is kept apart from memory. Why: memory is handed to every session, and an explanation of one module is not a lesson for all. Reversible: yes.

## Alternatives rejected

- OPT-1, a layout written by hand: rejected because ordering layers to cross few lines is the hard part, and it would be ours to maintain. The owner chose the package.
- OPT-3, `elkjs`: rejected because it is about 32 times the size, its licence is EPL-2.0 or GPL, and the nested groups it adds are not used.
- OPT-4, `cytoscape`: rejected because it would be a second drawing system, and parts drawn on a canvas cannot be reached by keyboard (AC-15).
- A table for rule results: rejected because it needs a migration to hold one latest result the ledger already has.
- Explanations as `app-*` memories: rejected because agents write those with no approval in the `onboard` loop, and AC-55 needs one.
