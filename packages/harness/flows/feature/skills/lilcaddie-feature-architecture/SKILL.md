---
name: lilcaddie-feature-architecture
description: 'Use when a lilcaddie feature run is in its architecture phase: fixing the shape of the solution and recording the decisions behind it.'
---

# Architecture

Fix the shape of the solution and record why, so the choices can be understood without this conversation.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `architecture`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/spec.md`, `docs/features/<slug>/investigation.md`, `docs/features/<slug>/research.md`, `docs/features/<slug>/impact.md` and `docs/features/<slug>/plan.md`.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

Two files: `docs/features/<slug>/architecture.md`, then `docs/features/<slug>/design.md`. One `decision_record` call per decision. And, where the project uses rule packs, a `- pattern: <id>` line in `docs/features/<slug>/spec.md` for each library pattern the design uses. The headings below are those of `architecture.md`; step 9 gives those of `design.md`.

Use exactly these headings, in this order:

```markdown
# <Feature name> — architecture

## Approach

The solution in one paragraph, and how it fits what already exists.

## Components

- `src/orders/export.ts` — builds the rows. New.
- `src/api/orders.ts` — the route. Changed.

## File placement

- `src/orders/export.ts` — used by: orders only. Kind: source. Role: builds data for a route. Copies: `src/orders/list.ts`, beside it.

## Data flow

1. The browser requests `GET /orders/export`.
2. …

## Decisions

- **D-1** Use OPT-2, the `csv-stringify` package. Why: widely used, maintained, and it streams. Reversible: yes, it sits behind one module.
- **D-2** Stream the file instead of building it in memory. Why: exports reach hundreds of thousands of rows. Reversible: yes.

## Alternatives rejected

- OPT-1, write it by hand: rejected because quoting rules are easy to get wrong.
- OPT-3, `papaparse`: rejected because it is browser-first and its last release is over a year old.
```

## 3. Steps

1. Write "Approach" and "Components". One line per component.
2. Write "File placement": one line for every NEW file or folder under "Components", giving its path, the answers to the three questions below, and the existing file whose placement and naming it copies. If the work adds no file, write "None: no new file." Answer the questions in this order. (1) Who uses it? One folder: it goes inside that folder. Several folders of one package: it goes where that package already keeps what its folders share. Several packages: it goes in the lowest package that all of them are already allowed to import. (2) What kind of file is it: source, test, configuration, generated output, script, document, test data? It goes where "Constraints" in `investigation.md` shows that kind lives. (3) What role does it play among the source files, for example a route, a stored-data definition, a screen? It takes the folder and the name pattern that existing files of that role have.
3. Write "Data flow" as numbered steps following one request from start to finish.
4. List every real choice under "Decisions", numbered `D-1`, `D-2`, …, each with its reason and whether it can be undone.
5. For EACH decision, call `decision_record` with: `question`, `chosen`, `rationale`, `options`, `reversibility` (`two-way` or `one-way`) and `confidence` (0 to 1).
6. Answer EVERY option in `research.md` by its id. The one you choose goes under "Decisions" ("D-1 Use OPT-2 …"). Every other one goes under "Alternatives rejected", by id, with the specific reason it lost.
7. NAME THE PATTERNS. Run `lilcaddie standards list` and compare the design with the architecture patterns it lists. For each one this design uses that `standards_obligations` does not list yet (a saga, a circuit breaker, cache-aside), read it with `standards_explain`, add a line `- pattern: <id>` under "Capabilities" in `spec.md` in place of `- none` if that stands there, and name the pattern in the decision that chose it. Then call `standards_obligations` again: it lists what each pattern requires, and says so if the project is too small for one.
8. If the architecture means a task should change, edit that task line in `plan.md` now.
9. Write `docs/features/<slug>/design.md`: the system design, which a person who has read nothing else reads first. It is the same design as `architecture.md` told from further away, in plain words, with pictures. Give it exactly three sections, in this order. "What it does": two or three sentences on what a user can do once this exists. "The parts": a diagram of the components and what connects them, then one line for each box saying what it is and whether it is new or changed. "How it flows": a diagram following one request from start to finish, then one sentence on what it shows.
10. Draw every diagram in `design.md` in Mermaid, as a fenced block whose opening line is three backticks followed by the word `mermaid`. Start "The parts" with the line `flowchart LR` and write one line per connection, such as `route[Orders route] --> export[Export builder]`. Start "How it flows" with `sequenceDiagram` and write one line per step, such as `Browser->>Orders route: GET /orders/export`. Name each box with the words "Components" uses. A diagram has at most twelve boxes: one that needs more is two diagrams.
11. Call `loop_advance`.

## 4. You MUST

- Follow the conventions the investigation found. Any departure MUST be a recorded decision with a reason.
- Set `reversibility` to `one-way` for anything expensive or impossible to undo: a data migration, a public interface, a new dependency others will build on.
- Choose the smallest design that meets the acceptance criteria.
- Name every `OPT-` id from `research.md` in this file, as chosen or as rejected.
- Record adding any new dependency as a decision, and tell the user: a dependency needs their agreement.
- Give each new file one job that you can state in a sentence without the word "and". Code that changes for the same reason goes in the same file; code that changes for different reasons goes in different files.
- For every step of "Data flow" where data arrives from outside the process, name the one place that checks it (type, size, range, allowed values) before anything uses it, and the one place that decides whether this caller may act on this record.
- For every step of "Data flow" that reads or loops over something whose size a caller or the data controls, write the largest size it must handle and what keeps the work bounded: a limit, pages, or a stream.
- When the design needs a new package, module or project folder, name the existing one whose layout it copies (manifest, scripts, shared configuration, entry file, README, first test), or the generator that the documentation of the tool itself gives. It MUST be reachable from the build, test and lint commands the repository already runs.
- For anything two callers can do at the same moment to the same stored record, say under "Data flow" what makes the read and the write that follows it one step: a transaction, a lock, a conditional write.
- When a component is a second implementation of an interface that exists, or replaces a function others call, state under "Components" that it accepts every input the existing one accepts, returns the same kinds of result, and fails only in the ways existing callers already handle. Anything narrower is a change to a public interface: record it as a `one-way` decision.

## 5. You MUST NOT

- You MUST NOT label a one-way decision `two-way` to avoid waiting for a human.
- You MUST NOT design for a need that no acceptance criterion states.
- You MUST NOT make a lower folder or package import a higher one, or close a circle of imports. If two places need the same code, move that code down to where both may import it.
- You MUST NOT arrange new files in a second way beside the way the repository already arranges them.
- You MUST NOT add a file or folder with a catch-all name such as `utils`, `helpers`, `common` or `misc`. Name it for the one job it does. The only exception is adding to one that already exists, for code that more than one folder uses.
- You MUST NOT add an interface, a base type, an option or a setting that has one use in this design. It is added when a second real use exists.
- You MUST NOT choose a package or an approach that `research.md` did not examine. If you need one, STOP.
- You MUST NOT leave an option from the research unanswered. Rejecting it with a reason is required.
- You MUST NOT put in `design.md` a part, a step or a decision that `architecture.md` does not have.
- You MUST NOT write code in this phase.
- You MUST NOT change anything in `spec.md` but the `- pattern: <id>` lines under its "Capabilities" heading.
- You MUST NOT tag a pattern to look thorough. A tag is a decision to build it, and its checks then have to pass.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- `decision_record` answers that a decision needs human approval. Tell the user which decision is waiting, then carry on with work that does not depend on it.
- No design meets every criterion.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/architecture.md` exists.
- It has the sections "Approach", "Components", "File placement", "Data flow", "Decisions", "Alternatives rejected", and none is empty.
- Every `OPT-<number>` id that appears in `research.md` also appears in `architecture.md`.
- `plan.md` still isolates the work, and every file in one of its `Files:` lines that does not exist yet is named, by that exact path, under "File placement".
- `docs/features/<slug>/design.md` exists, has the sections "What it does", "The parts", "How it flows" with none empty, and holds at least one Mermaid diagram that is not empty.
- Where the project uses rule packs: every library pattern the design uses is tagged in `spec.md`, and lilcaddie has fixed what the work owes again, with those patterns in it.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan audit reads `architecture.md` and `plan.md` together and reports where they disagree.
