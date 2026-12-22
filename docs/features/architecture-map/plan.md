# Architecture map — plan

## Review of inputs

- (a) spec.md against investigation.md: every criterion has a place. The graph, the counts and the profile come from the code map (AC-1 to AC-17, AC-27 to AC-33); proposals from the run-less decisions (AC-55 to AC-57, AC-63, AC-64); the page from the viewer's routes. File length (AC-29) is not stored, so it is read from the files, which the investigation measured as fast enough at 744 files. No conflicts.
- (b) spec.md against impact.md: every risk is covered. R1: T-18 and T-19. R2: T-20, T-23. R3: T-24, T-38. R4: T-15, T-16. R5: T-11, T-17. R6: T-4, T-7. R7: T-9, T-10. R8: T-3, T-24. R9: T-42, T-45. R10: avoided, see the next line. R11: T-41, T-42. R12: T-29 to T-35, three tools. No conflicts.
- impact.md expected a new table, with a one-way migration. Planning found that neither is needed: an approved proposal can be read from its decision with its event, and the last rule check from the last event of its kind, which has an index (`events_kind`). This touches less than impact.md allowed for. Its `high` rating stays, since rows in the ledger cannot be taken back.
- (c) Unknowns in investigation.md: none blocks a criterion. The time for 5,000 files (AC-60) and how a diagram of 40 parts reads (AC-16) are settled by tests and screenshots.
- (d) research.md against investigation.md: OPT-2 fits. Each level is its own diagram, so dagre's fault with nested groups is not met. The owner agreed to `@dagrejs/dagre` on 2026-12-22. Version 3.1.5 is older than the 7-day release wait. No conflicts.
- (e) Names: the documents agree on part, module, feature, connection, measured, written and rule. No conflicts.
- plan-audit.md, first audit: F-1 is fixed by T-23 and T-49, F-3 by T-26, F-5 by T-54, F-6 by T-16. F-2 and F-4 are limits written in architecture.md; T-5 and T-9 now say what bounds the lists instead.
- Unknowns carried forward: whether three memory tests pass outside an agent's process; how rules are laid out in other repositories, which fixtures stand in for.

## Approach

The facts come first, then what records and answers, then what shows it. U-1
(the graph), U-2 (the rules) and U-7 (the layout) depend on nothing and can be
built at the same time. U-3 joins the first two in the engine. After it, U-4
(command line), U-5 (agents' tools) and U-6 (the dashboard's server) can be
built at the same time. U-8, the page, needs U-6 and U-7. U-9, the documents,
comes last, when names are settled.

How a rule gets its state, since most of the risk is there:

1. Rules are read from the project's own files, each with its line.
2. A rule is judged by a tool only where its text names one, as `Enforced by:
**lint**` does. That name leads to the project's own lint or typecheck
   command. Tests are not run by the rule check.
3. A message that carries a rule's id breaks that rule. "Met" needs a command
   that ended without an error. When a command fails, the rules it did not
   mention are "not checked", because it may have stopped early.
4. Results of rule packs are those of the last time a standards gate judged
   them in any run, passed or failed. That record holds each control's result,
   with no place in the code, and the page says so.

## Work units

### U-1 The graph of an application

Files: `packages/core/src/architecture/parts.ts`, `packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`, `packages/core/src/architecture/topics.ts`
Depends on: none

- [x] T-1 [AC-1] [AC-2] [AC-11] [AC-53] Add the ids of parts with a parser that bounds their length: the application, `package:`, `module:`, `file:`, `feature:` (`packages/core/src/architecture/parts.ts`)
- [x] T-2 [AC-52] Add `closestParts`, returning up to 5 parts with the nearest names (`packages/core/src/architecture/parts.ts`)
- [x] T-3 [AC-1] [AC-2] [AC-5] [AC-6] [AC-60] Add `readGraph`, which reads `indexed_files` with `code_refs` once into packages, modules, files (`packages/core/src/architecture/graph.ts`)
- [x] T-4 [AC-3] [AC-4] [AC-17] Add `connections`, counting the importing files between any two parts, with the imports that were not resolved (`packages/core/src/architecture/graph.ts`)
- [x] T-5 [AC-5] [AC-6] [AC-7] [AC-8] [AC-9] [AC-12] [AC-13] [AC-14] Add `levelOf`, giving the contents of a part, its outside neighbours, its path from the application, which 40 are drawn, with every part kept in the list (`packages/core/src/architecture/graph.ts`)
- [x] T-6 [AC-27] [AC-28] [AC-29] [AC-31] [AC-32] [AC-33] Add `adviceFor` with the checks for circles, hubs, long files, ordered by dependents (`packages/core/src/architecture/advice.ts`)
- [x] T-7 [AC-30] Add the check for modules no test imports, left out where the language's imports are not resolved (`packages/core/src/architecture/advice.ts`)
- [x] T-8 [AC-23] [AC-24] Add `topicsOf`, giving what is measured about each of the eight topics (`packages/core/src/architecture/topics.ts`)

### U-2 The rules of a project

Files: `packages/core/src/architecture/rules.ts`, `packages/core/src/architecture/rule_output.ts`
Depends on: none

- [x] T-9 [AC-34] [AC-44] [AC-45] Add `findRulesFiles`, returning the agent instruction files, the standards documents they name, what was looked for, what could not be read or was too large, with no limit on the rules in a file (`packages/core/src/architecture/rules.ts`)
- [x] T-10 [AC-34] [AC-35] Add `parseRules`, reading rules from headings, bold ids, plain list items, each with its line (`packages/core/src/architecture/rules.ts`)
- [x] T-11 [AC-36] [AC-40] Read from a rule's own text which kind of command enforces it (`packages/core/src/architecture/rules.ts`)
- [x] T-12 [AC-34] [AC-35] Add the controls of rule packs the project has taken up, through `readProjectPacks`, `approvedPacks`, `bundledLibrary` (`packages/core/src/architecture/rules.ts`)
- [x] T-13 [AC-37] [AC-39] Add `brokenRules`, finding rule ids with a file position in a command's output (`packages/core/src/architecture/rule_output.ts`)

### U-3 The engine records and answers

Files: `packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`, `packages/core/src/architecture/README.md`, `packages/core/src/engine/map_proposals.ts`, `packages/core/src/engine/rule_check.ts`, `packages/core/src/engine/architecture.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/wording.ts`, `packages/core/src/store/schema.ts`, `packages/core/src/store/ledger.ts`, `packages/core/src/index.ts`
Depends on: U-1, U-2

- [x] T-14 [AC-46] Add the event kind `rules.checked` (`packages/core/src/store/ledger.ts`)
- [x] T-15 [AC-47] [AC-48] Add `checkRules`, refusing an untrusted checkout before anything runs (`packages/core/src/engine/rule_check.ts`)
- [x] T-16 [AC-46] [AC-49] Run the enforcing commands of the application profile through `execCommand`, once the index is refreshed (`packages/core/src/engine/rule_check.ts`)
- [x] T-17 [AC-36] [AC-40] [AC-41] [AC-46] Record the bounded results with the fingerprint of the indexed source in one event (`packages/core/src/engine/rule_check.ts`)
- [x] T-18 [AC-55] Add the decision source `map` (`packages/core/src/store/schema.ts`)
- [x] T-19 [AC-18] [AC-56] Make `settleDecision` end at an approved map proposal, so that it is not written to memory (`packages/core/src/engine/records.ts`)
- [x] T-20 [AC-55] [AC-57] Add `proposeForMap`, keeping an explanation, a feature, a walkthrough or a reading of a rule as a pending decision with the hashes of the files it describes (`packages/core/src/engine/map_proposals.ts`)
- [x] T-21 [AC-18] [AC-22] [AC-25] [AC-42] Add `approvedNotes`, returning the newest approved text for each subject with the files that changed since (`packages/core/src/engine/map_proposals.ts`)
- [x] T-22 [AC-63] [AC-64] Add `mapProposals`, listing the proposals that wait (`packages/core/src/engine/map_proposals.ts`)
- [x] T-23 [AC-18] [AC-19] [AC-20] [AC-21] [AC-26] [AC-7] [AC-37] [AC-38] [AC-42] [AC-43] [AC-62] [AC-63] Add `architectureView`, joining the level, notes, advice, rule states of one part, each statement labelled, with the approved features for the application (`packages/core/src/architecture/view.ts`)
- [x] T-24 [AC-50] [AC-54] [AC-59] Add `describeArchitecture`, the same view as text cut at a whole entry (`packages/core/src/architecture/describe.ts`)
- [x] T-25 [AC-51] [AC-52] [AC-60] [AC-61] Add `architectureOf`, gathering the inputs of a view from the store (`packages/core/src/engine/architecture.ts`)
- [x] T-26 [AC-36] [AC-41] Add `lastStandardsJudging`, reading each control's result from the newest judging at the enforce stage in `gate_results`, passed or failed (`packages/core/src/engine/architecture.ts`)
- [x] T-27 [AC-50] Expose the four operations on `Engine` (`packages/core/src/engine/engine.ts`)
- [x] T-28 [AC-50] Export what the apps need (`packages/core/src/index.ts`)
- [x] T-29 [AC-50] Name the commands that stand for the three new tools (`packages/core/src/engine/wording.ts`)
- [x] T-30 [AC-23] Describe the folder in its README (`packages/core/src/architecture/README.md`)

### U-4 The command line

Files: `apps/cli/src/commands/map.ts`
Depends on: U-3

- [x] T-31 [AC-50] [AC-51] Add `lilcaddie map part [<part>]` (`apps/cli/src/commands/map.ts`)
- [x] T-32 [AC-46] [AC-47] Add `lilcaddie map check` (`apps/cli/src/commands/map.ts`)
- [x] T-33 [AC-20] [AC-55] Add `lilcaddie map propose <kind>` (`apps/cli/src/commands/map.ts`)
- [x] T-34 [AC-64] Add `lilcaddie map proposals`, showing each draft with its approve command (`apps/cli/src/commands/map.ts`)

### U-5 The agents' tools

Files: `apps/mcp/src/server.ts`
Depends on: U-3

- [x] T-35 [AC-50] [AC-51] [AC-52] [AC-53] [AC-54] Add the tool `map_part` through `fromMap` (`apps/mcp/src/server.ts`)
- [x] T-36 [AC-55] [AC-56] [AC-57] Add the tool `map_propose` (`apps/mcp/src/server.ts`)
- [x] T-37 [AC-46] [AC-47] Add the tool `map_check` (`apps/mcp/src/server.ts`)

### U-6 The dashboard's server

Files: `packages/viewer/src/api.ts`, `packages/viewer/src/architecture.ts`, `packages/viewer/src/server.ts`
Depends on: U-3

- [x] T-38 [AC-50] [AC-59] Add the schema of the view with its path (`packages/viewer/src/api.ts`)
- [x] T-39 [AC-49] [AC-60] [AC-61] Add `architectureAnswer`, calling `engine.architectureOf` (`packages/viewer/src/architecture.ts`)
- [x] T-40 [AC-53] [AC-58] [AC-62] Answer `GET /api/architecture` behind the key check (`packages/viewer/src/server.ts`)

### U-7 The layout of a diagram

Files: `packages/viewer/package.json`, `pnpm-lock.yaml`, `packages/viewer/src/web/architecture_layout.ts`
Depends on: none

- [x] T-41 [AC-3] Add `@dagrejs/dagre` 3.1.5 as a development dependency of the viewer, whose page is bundled (`packages/viewer/package.json`, `pnpm-lock.yaml`)
- [x] T-42 [AC-3] [AC-12] Add `layOut`, returning a position for each part drawn, the only place that calls dagre (`packages/viewer/src/web/architecture_layout.ts`)

### U-8 The page

Files: `packages/viewer/src/web/route.ts`, `packages/viewer/src/web/client.ts`, `packages/viewer/src/web/app.tsx`, `packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/architecture_diagram.tsx`, `packages/viewer/src/web/architecture_panels.tsx`
Depends on: U-6, U-7

- [x] T-43 [AC-11] Add the page `architecture` with its part to the routes (`packages/viewer/src/web/route.ts`)
- [x] T-44 [AC-1] Add `useArchitecture`, reading one part through `read` (`packages/viewer/src/web/client.ts`)
- [x] T-45 [AC-3] [AC-4] [AC-8] [AC-15] [AC-26] [AC-37] [AC-38] Draw a level with `@xyflow/react`, each part a focusable button, with its marks (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-46 [AC-17] [AC-18] [AC-19] [AC-20] [AC-21] [AC-22] [AC-23] [AC-24] [AC-25] Show the explanation, the counts, the topics, the walkthrough (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-47 [AC-31] [AC-33] Show the advice with its measurement (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-48 [AC-34] [AC-35] [AC-36] [AC-39] [AC-40] [AC-41] [AC-42] [AC-43] [AC-44] [AC-45] Show the rules with their state (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-49 [AC-5] [AC-6] [AC-7] [AC-9] [AC-10] [AC-13] [AC-14] [AC-16] [AC-61] [AC-62] [AC-64] Compose the page: path, diagram, text list, the features to open, panels, empty states (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-50 [AC-1] Give the page its place in the navigation (`packages/viewer/src/web/app.tsx`)

### U-9 The documents

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `apps/mcp/README.md`, `packages/core/README.md`, `packages/viewer/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/index.html`, `site/docs.html`
Depends on: U-4, U-5, U-8

- [x] T-51 [AC-50] List the three tools, now thirty-eight in all, wherever tools are counted (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `apps/mcp/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/index.html`)
- [x] T-52 [AC-20] [AC-46] Explain the map, the rule check, the proposals (`docs/GUIDE.md`, `packages/viewer/README.md`, `packages/viewer/src/docs/sections/commands.ts`)
- [x] T-53 [AC-23] Add the new README to the index of documents (`docs/README.md`)
- [x] T-54 [AC-23] Add the folder to the list of the engine's folders with what it imports (`packages/core/README.md`)
- [x] T-55 [AC-20] Generate the web copy of the guide with its own script (`site/docs.html`)
