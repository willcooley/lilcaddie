---
name: lilcaddie-agent-instructions-survey
description: 'Use when a lilcaddie agent-instructions run is in its survey phase: establishing from the project itself which languages, frameworks and versions it uses, how it is designed and how work flows through it, before any rule is researched or written.'
---

# Survey

Find out what this project is by reading it. Every rule written later rests on a fact found here, so a guess here becomes a wrong rule there.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `survey`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It lists the packages, the commands and the documents to read first.
3. Read the documents it lists, and every agent instruction file already here: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules`, and any file they point to.

## 2. Write

Exactly one file: `docs/agent-instructions/<slug>/survey.md`. And two outputs: `slug` and `mode`. Number every fact `F-1`, `F-2`, … and name the file it rests on.

Use exactly these headings, in this order:

```markdown
# <Project> — survey

## Languages and runtimes

- F-1 TypeScript 5.9, from `package.json` (`devDependencies.typescript`) and the lockfile.

## Frameworks and libraries

## Design paradigm

## System design

## Worktree and workflow

## Existing agent instructions

## Not established
```

## 3. Steps

1. Choose a slug: lower case letters, digits and hyphens, starting with a letter. Call `output_set` with `slug` before writing anything.
2. Languages and runtimes. Read every manifest and version file: `package.json` (`engines`, `packageManager`), `.nvmrc`, `.tool-versions`, `mise.toml`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `build.gradle`, `*.csproj`, `Gemfile`, `composer.json`, and the compiler configuration. Take the version from the lockfile where the manifest gives a range.
3. Frameworks and libraries. From the same files, list each framework and the libraries the code is built around (web framework, ORM, validation, test runner, linter, formatter, build tool), with the exact resolved version. For each, find one file that uses it, so the next phase knows which of its features are in use.
4. Design paradigm. Establish from the code, with `map_file` on the central files: object-oriented, functional, or mixed; how errors are handled; how outside data is validated; how state changes; how dependencies are passed. Count a pattern only when a document states it or you saw it in more than one file.
5. System design. Establish the modules or layers, which way imports point, where a request or command enters, where data is stored, and what crosses a trust boundary (network, files, user input, other processes).
6. Worktree and workflow. Read the git configuration and history: the default branch, branch naming, how changes are merged, whether worktrees are used, what CI runs, and which command must pass before work is called done.
7. Existing agent instructions. For each instruction file you read, say what it covers. Where an instruction says something the code no longer does, record which instruction and what the code does.
8. Under "Not established", list everything the repository does not answer.
9. Call `output_set` with `mode`: `new` if no agent instruction file exists, `refine` if one does.
10. Call `loop_advance`.

## 4. You MUST

- Take what the code does as the truth. A README or a comment is a lead: confirm it in the code before recording it.
- Record versions exactly as resolved, never "latest". The research phase looks up documentation for that version and no other.
- Keep each fact to one or two sentences and one file path. Record more facts, not longer ones.
- Treat a gap as a finding: write it under "Not established".

## 5. You MUST NOT

- You MUST NOT change anything outside `docs/agent-instructions/<slug>/`. The phase's gate fails on any other change.
- You MUST NOT install or upgrade anything to learn a version.
- You MUST NOT fill a gap with what such a project usually does.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The repository holds more than one project and the goal does not say which.
- No manifest or version file exists, so no language version can be established.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/agent-instructions/<slug>/survey.md` exists with the sections "Languages and runtimes", "Frameworks and libraries", "Design paradigm", "System design", "Worktree and workflow", "Existing agent instructions", "Not established", none empty ("None" plus a reason counts).
- It contains at least 5 ids of the form `F-<number>`.
- The outputs `slug` and `mode` are set.
- Nothing outside the run's folder changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The research phase looks up official sources for exactly the versions listed here, and the design phase cites `F-` items as the reason for rules. A fact missing here is a rule nobody can justify later.
