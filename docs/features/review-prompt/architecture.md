# A review's instructions written by lilcaddie, not by the builder — architecture

## Approach

A loop's phase may say it has a reviewer: which template the reviewer's instructions are rendered from, where the specification is, which document the reviewer writes, and which paths are not part of the change. When the session in such a phase asks, the engine reads the specification, takes the text of the change from git, derives a fingerprint from both, renders the flow's template with them, writes the result to a file and records it exactly as it records any file it renders: one `artifact.rendered` event holding the data, and one `artifacts` row. A new built-in gate, `instructed`, passes a phase only when instructions were issued in this visit, their file is as recorded, the specification and change still give the same fingerprint, and the reviewer's document names that fingerprint. The feature flow's review and audit phases use it; their instructions templates are generated from the same lists their skills are generated from. Nothing else in the engine changes shape: no new event kind, no new table, no dependency.

## Components

- `packages/core/src/orchestrator/worktree.ts` — `changeSince`: the text and the file list of what differs between a commit and the working tree. Changed.
- `packages/core/src/loop/definition.ts` — the `reviewer` field of a phase and the `instructed` gate type. Changed.
- `packages/core/src/loop/gates.ts` — `instructedGate`, and `instructions()` on `GateContext`. Changed.
- `packages/core/src/engine/instructions.ts` — `issueInstructions`, `shownInstructions`, and what a gate is told about them. New.
- `packages/core/src/engine/attach.ts` — `startCommit` exported. Changed.
- `packages/core/src/engine/advance.ts`, `routing.ts`, `packages/core/src/project/ci.ts`, `gate_test.ts` — supply `instructions()` where a `GateContext` is built. Changed.
- `packages/core/src/engine/engine.ts`, `describe.ts`, `packages/core/src/index.ts` — the two operations on `Engine`, the gate's line in a status, the exports. Changed.
- `apps/mcp/src/server.ts` — the `instructions_issue` tool. Changed.
- `apps/cli/src/commands/record.ts` — `lilcaddie instructions` and `lilcaddie instructions show`. Changed.
- `packages/harness/scripts/flows/lib.cjs`, `feature-specs.cjs` — the feature flow's reviewer, gate, skill steps and the two templates. Changed.
- `packages/harness/flows/feature/artifacts/review-instructions.json`, `review-instructions.md`, `audit-instructions.json`, `audit-instructions.md` — the templates. New, generated.
- `packages/harness/flows/feature/loops/feature.json`, `skills/lilcaddie-feature-review/SKILL.md`, `skills/lilcaddie-feature-audit/SKILL.md` — changed, generated.
- `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, the viewer's guide sections, `site/docs.html` — what people are told. Changed.

## File placement

- `packages/core/src/engine/instructions.ts` — used by: the engine only (`engine.ts`, `advance.ts`). Kind: source. Role: one engine operation with its record, as `observe.ts` is. Copies: `packages/core/src/engine/observe.ts`, beside it; its test is `instructions.test.ts` beside it, as `roles.test.ts` is.
- `packages/harness/flows/feature/artifacts/review-instructions.json` and `.md`, `audit-instructions.json` and `.md` — used by: the feature flow only. Kind: generated output. Role: an artifact template of a flow. Copies: `packages/harness/flows/feature/artifacts/feature-report.json` and `feature-report.md`, beside them.

## Data flow

1. The session in the review phase calls `instructions_issue` (or runs `lilcaddie instructions`). It takes no input, so there is nothing from the caller to check.
2. `issueInstructions` finds the live run (`requireActive`), its phase (`positionOf`) and whether this caller may act in it (`assertTurn`, the one place that decides that). A phase with no `reviewer` is refused.
3. It renders the specification's path from the run's outputs and reads the file. This is data from outside the process: `instructions.ts` checks that the path stays inside the repository, that the file exists, and that its text is at most 100,000 characters, before anything uses it.
4. It reads the commit the run began on (`startCommit`) and calls `changeSince` with the paths to leave out: the phase's own exclusions, rendered from the outputs, and every file lilcaddie wrote. `changeSince` runs git with fixed options through the existing runner, whose output cap bounds the read; past the cap the operation refuses and says the change is too large to issue instructions for. Untracked files are at most 2,000; past that it refuses the same way. An empty change is refused.
5. It derives the fingerprint: the first 16 characters of `sha256(canonicalJson({template, phase, specification, change}))`, over the whole change whether or not its text will be embedded.
6. It builds the data for the template: the run's id, the phase, the outputs, the specification's path and text, the change's file list and (up to 200,000 characters) its text, the document to write, and the fingerprint. `renderArtifact` checks the output path and gives the bytes.
7. It writes the file, then in one transaction emits `artifact.rendered` (with the data) and inserts the `artifacts` row. Two sessions asking at once each write the same bytes for the same state; the transaction is the store's own, so the rows are whole.
8. The answer names the file, the fingerprint and the one sentence to give a session that has not seen the work: read that file and do what it says.
9. The reviewing session reads the file, reviews, and writes its document with the fingerprint in it. The builder's session sets the verdict the document gives and calls `loop_advance`.
10. `instructedGate` asks `GateContext.instructions()`, which reads the newest `artifacts` row of the phase's template made since the phase was entered, checks its file against the recorded hash, and derives the fingerprint again from the specification and the change as they are now (steps 3 to 5, without writing). The gate then reads the reviewer's document, of at most 1,000,000 characters, and looks for the issued fingerprint.
11. `lilcaddie instructions show` reads the newest such row of a run and renders the text again from the data in its event, so it shows what was issued even if the file has gone.

## Decisions

- **D-1** Use OPT-1: take the text of the change from git through the engine's own runner. Why: no dependency, and it is the text every reviewer expects. Reversible: yes, it is one function.
- **D-2** Write the instructions to a file and answer with its path, instead of returning their text. Why: a tool's answer is cut at 24,000 characters and the instructions may hold 300,000; a session copying that much text onward would also alter it. Reversible: yes.
- **D-3** Render and record the instructions as the engine already renders and records artifacts, with the gathered specification and change as the data. Why: the record, the hash check, the re-rendering and the exclusion from the tree's fingerprint all exist; no new event kind or table. Reversible: yes; the rows are ordinary artifact rows.
- **D-4** Bind a review to its instructions by having the reviewer's document name the fingerprint, checked by a new built-in gate type `instructed`. Why: the document is the one thing the reviewing session itself produces, so the mark travels with the review; a built-in gate is typed and cannot be edited in a project as a gate file can. Reversible: yes; a loop that uses the gate stops using it.
- **D-5** Leave out of the change the feature's own documents folder and every file lilcaddie wrote. Why: AC-10; the plan, the architecture and the builder's reports would otherwise reach the reviewer inside the change. Reversible: yes; it is a list in the flow.
- **D-6** The audit's reviewer judges each criterion against the change alone: the code that delivers it and the test that proves it. It no longer checks that the earlier phases' documents agree. Why: the accepted goal gives the reviewer only the change and the specification; those phases' own gates had to pass for the run to reach the audit. What is lost: a second reading of the review, security and verification documents. Reversible: yes; it is the flow's text. Confidence is moderate, and the owner should see it.
- **D-7** Include untracked files by asking git to compare each with nothing (`--no-index`), and do not stage them or use a second index. Why: nothing in the repository is written to get the text. Reversible: yes.
- **D-8** Write the instructions under `.lilcaddie/reports/<run id>/`, where a run's rendered report already goes by default, and not in the feature's documents folder. Why: they hold a copy of the whole change, which does not belong in the repository's documents; the text can always be shown again from the record. Reversible: yes; it is one line in the template's file.

## Alternatives rejected

- OPT-2, `simple-git`: rejected because it is a second way to run git beside the one the engine guards, and adds a dependency for one call.
- OPT-3, `diff`: rejected because each file's old contents would still be read from git, and renames, binary files and untracked files would become code of ours.
- OPT-4, give the reviewer a commit to compare: rejected because AC-4 asks for the change in the instructions, uncommitted work has no commit, and the builder would word the request.
- A new evidence source `issued` beside `reported` and `observed`: rejected because an evidence row's data is cut at 64,000 characters, and the artifact record already does what is needed.
- A gate file (`.mjs`) in the flow: rejected because it would need the same new member of `GateContext`, and a project can edit a gate file.
- Using the phases' existing `apartFrom` to make another agent do the review: rejected for this work because it tells sessions apart by a name a person gives them and says nothing about what the reviewer is told; it can be combined later.
