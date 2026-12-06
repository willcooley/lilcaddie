# A review's instructions written by lilcaddie, not by the builder — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. One reading has to be fixed here: an answer from a lilcaddie tool is cut at 24,000 characters (`MAX_RESULT_CHARS` in `apps/mcp/src/server.ts`), and the instructions may hold 300,000. So where AC-1, AC-2 and AC-12 say the instructions are "returned", this plan has lilcaddie write them to a file and answer with where the file is, its fingerprint and the one sentence to give the reviewing session. The criteria about what the instructions contain are judged on that file. No conflict with what the specification asks for; the owner is told of this reading in the report.
- spec.md against impact.md: every risk is covered by a criterion or by a task below, except two that no task can remove and the impact analysis says so: a harness may give its subagent more than the instructions (a non-goal), and the audit no longer cross-checks the earlier phases' documents (T-36 keeps what can be kept; the architecture records the decision).
- research.md against investigation.md: the recommended option, OPT-1, fits: git is run only from `packages/core/src/orchestrator/worktree.ts`, and T-1 adds the call there. OPT-2 and OPT-3 are not used, so no dependency is added. OPT-4 is rejected by AC-4.
- investigation.md against itself: the engine already renders files from a flow's template and records them with their hash and the data they were rendered from (`packages/core/src/engine/run_artifacts.ts`, `packages/core/src/artifact/`), and already leaves such files out of the working tree's fingerprint (`writtenPaths` in `observe.ts`). The instructions are rendered and recorded the same way, so no new kind of event and no new table is needed. This removes the impact analysis's risk about an older build meeting an unknown event.
- Unknowns carried forward: whether git's text is the same on Windows and Linux (T-3 fixes the options; a test asserts exact text on both in CI); whether a subagent can call lilcaddie's tools (not relied on: the builder's session asks and records); whether an installed flow needs `trust` again after it is regenerated (it does for a project that updates; nothing in this work depends on it).

## Approach

The work goes bottom up. U-1 gives the engine the text of a change. U-2 lets a loop say that a phase has a reviewer and adds the gate that holds a phase to issued instructions. U-3 is the operation itself: gather the specification and the change, render the flow's template, write and record the file, and tell a gate what was issued in this visit and whether it still matches. U-4 and U-5 put that operation in front of an agent and a person. U-6 changes the feature flow alone: its review and audit phases name a reviewer, carry the new gate, and their skills tell the builder to ask and hand over; the instructions' own text is generated from the same lists the skills are generated from today. U-7 tells people. U-1 and U-2 can be built at the same time; U-4, U-5 and U-6 can be built at the same time once U-3 is done (U-6 needs only U-2 to generate, and U-3 to be driven in a test); U-7 is last.

## Work units

### U-1 The text of a change

Files: `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/orchestrator/README.md`, `packages/shared/src/text.ts`, `packages/shared/src/errors.ts`
Depends on: none

- [x] T-1 [AC-4] Add `changeSince(root, commit, exclude)`, returning the text of what differs between a commit and the working tree, untracked files included, by calling the existing `git` runner (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-2 [AC-5] Return with that text the sorted list of the files that differ (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-3 [AC-9] Fix every git option that alters the text (colour, external tools, text conversion, prefixes, rename detection, quoting of paths) so that the same change gives the same text (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-4 [AC-10] Leave out of the change the paths the caller excludes, beside `.lilcaddie/state` through the existing `EXCLUDE_STATE` (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-43 [AC-4] [R-1] Read a new file with `lstat`: show a link as git does (mode 120000, its target), and name, never read, a file that is not regular or that a link leads out of the repository to (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-44 [AC-6] [R-9] Add `quotedPath`, quoting a name as git does, and use it in every header and line written for a new file (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-45 [AC-5] [R-3] [R-4] Gather text only up to a limit the caller gives, return null past it with the files and a digest of every file's content, hash large files a piece at a time, drop the 2,000-file refusal, and take a set of files to leave out so git is asked for the whole difference once (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-46 [AC-9] [R-16] [R-18] [R-19] Pin the algorithm, context, inter-hunk context and indent heuristic, say in the comment what cannot be pinned, make the file lists `readonly`, and export no unused limit (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-69 [AC-5] [AC-18] [R-2] [R-5] List the changed files and their line counts with one `--numstat --no-renames` call, so a rename lists both paths; never load a tracked difference whose lines alone pass the limit; read files for the digest only within 2,000 files and 16 MiB, and mark the rest by size and time (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-70 [R-3] Drop the local `realPathOf` and call `isInside(root, absolute)`, which resolves both sides (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-71 [AC-9] [R-4] Say in the comment that `core.quotePath` and `diff.orderFile` are not pinned, and why (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-76 [AC-5] [AC-18] [R-2] Ask git for the tracked difference with its output capped at three bytes a character of the limit, and list the files, not refuse, when git says more (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-77 [R-4] Decide once, in `fileFound`, whether a path is gone, a link, not a regular file, out of the repository or a regular file, for both the digest and the text of a new file (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-82 [AC-4] [AC-5] [R-5] Count the change's limit in characters with a shared `characterCount`, which the specification's limit uses too, and cap git's output at four bytes a character (`packages/shared/src/text.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/engine/instructions.ts`)
- [x] T-83 [R-2] Export none of the change's types and `Recorded`, which nothing else imports; the build writes them into the declarations where needed. The no-limit overload of `changeSince` stays: the tests ask for a whole change through it (`packages/core/src/orchestrator/worktree.ts`, `packages/core/src/engine/run_artifacts.ts`)
- [x] T-84 [R-3] Use one `splitZ` for every NUL-separated git listing in the file (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-89 [AC-4] [AC-5] [R-1] Count the change's lines with renames found, as its text is made, reading both paths of a renamed file from `--numstat -z`, so a small rename is shown, not listed (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-90 [AC-5] [R-2] Take a command runner's missing answer for the change's text as too long, so the files are listed, not refused (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-91 [R-3] Hash every file in `worktree.ts` with `hashOfFile` (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-92 [R-4] Keep the no-limit overload of `changeSince`, which the tests use, as decided during the build (no file changes)
- [x] T-95 [AC-4] [AC-18] [R-1] Name a new file, and do not read it, once the budget of files and bytes read is spent, so binary files cannot be read without bound (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-96 [AC-5] [R-2] Keep taking a command runner's missing answer as a change too long to hold, as the owner chose (no file changes)
- [x] T-97 [R-3] Keep the no-limit overload of `changeSince`, as decided (no file changes)
- [x] T-98 [R-4] Write the most bytes UTF-8 takes for a character once, as `MAX_UTF8_BYTES_PER_CHARACTER`, and use it for both the specification's and the change's caps (`packages/shared/src/text.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/engine/instructions.ts`)
- [x] T-99 [R-6] List `changeSince` and `quotedPath` in the orchestrator's README (`packages/core/src/orchestrator/README.md`)
- [x] T-101 [AC-17] [AC-21] [R-1] Add `whyUnread`, which says why a file could not be read from the system's code alone, never its message, which names the absolute path (`packages/shared/src/errors.ts`)
- [x] T-104 [AC-5] [R-3] Keep a command runner's missing answer taken as a change too long to hold, as the owner chose (no file changes)
- [x] T-107 [AC-5] [R-2] Say in `gitWithin`'s comment what the code does when a runner gives no answer, not the story of the choice (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-109 [AC-4] [AC-9] [R-4] Write a new file's mode in its header as git does, and count the mode in its digest, so a new file made executable is told apart (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-110 [AC-18] [R-1] Build a regular file's mark, its mode then what it holds, in one function, `regularMark`, for both the digest and a new file's text (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-115 [AC-9] [R-2] Pin `--full-index`, so git's `index` lines name each version in full and the text cannot change with how git shortens names (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-118 [AC-18] [R-4] Keep the 4,000-file limit on what is looked at, which the guide states, as the owner chose when the ninth review asked for a bound (no file changes)
- [x] T-119 [R-6] Keep the no-limit overload of `changeSince`, which the tests use, as decided (no file changes)
- [x] T-120 [AC-5] [R-1] Remove the no-limit form of `changeSince` after the eleventh review asked a fourth time: every caller gives a limit, and a runner that gives no answer always leaves the list of files. This reverses decision d_mxbcdmse28fdb5, which T-119 kept (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-122 [AC-17] [R-1] Keep the template's `Instructions: {{fingerprint}}` line and the gate's `instructionsLine` as they are; the twelfth review's finding is met by the flow test that holds them equal, written in the tests phase (no file changes)
- [x] T-121 [AC-4] [R-2] Name a new file that is not valid UTF-8 as binary, as one holding a zero byte is, rather than showing it with replacement characters (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-111 [AC-18] [R-2] Look at no more than 4,000 files on disk for one change; past that a file is named only, in the text and in the digest (`packages/core/src/orchestrator/worktree.ts`)

### U-2 A phase with a reviewer, and its gate

Files: `packages/core/src/loop/definition.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/loop/README.md`, `packages/core/src/engine/describe.ts`
Depends on: none

- [x] T-5 [AC-1] [AC-2] Add an optional `reviewer` to the phase schema: the template its instructions are rendered from, where the specification is, the document the reviewer writes, and the paths left out of the change (`packages/core/src/loop/definition.ts`)
- [x] T-6 [AC-14] [AC-15] Add the gate type `instructed` to the gate schema and to `gateLabel` (`packages/core/src/loop/definition.ts`)
- [x] T-7 [AC-20] Refuse at load a loop whose phase has an `instructed` gate and no `reviewer`, in the existing cross-checks (`packages/core/src/loop/definition.ts`)
- [x] T-8 [AC-14] Add `instructions()` to `GateContext`: what was issued in this visit, whether its file is as recorded, and the fingerprint of the specification and change as they are now (`packages/core/src/loop/gates.ts`)
- [x] T-9 [AC-16] Add `instructedGate`, refusing when nothing was issued in this visit and saying to ask for the instructions (`packages/core/src/loop/gates.ts`)
- [x] T-10 [AC-18] Refuse in `instructedGate` when the fingerprint now differs from the one issued, saying to ask again (`packages/core/src/loop/gates.ts`)
- [x] T-11 [AC-17] Refuse in `instructedGate` when the reviewer's document does not name the issued fingerprint, naming the fingerprint expected (`packages/core/src/loop/gates.ts`)
- [x] T-12 [AC-14] [AC-15] Pass `instructedGate` otherwise, and call it from the switch in `evaluateGate` (`packages/core/src/loop/gates.ts`)
- [x] T-13 [AC-24] [AC-25] Describe the gate in a status as: ask for the instructions, pass them on unchanged, and the document must name their fingerprint (`packages/core/src/engine/describe.ts`)
- [x] T-14 [AC-14] List the gate and the `reviewer` field in the loop folder's README (`packages/core/src/loop/README.md`)
- [x] T-47 [AC-18] [R-5] Tell the gate why the fingerprint cannot be worked out now, and report the gate unjudged with that cause (`packages/core/src/loop/gates.ts`)
- [x] T-48 [AC-1] [R-12] Add `describeIssued`, the one wording of what the builder is told once instructions are issued (`packages/core/src/engine/describe.ts`)
- [x] T-49 [AC-14] [R-8] Say in the loop README that the document and specification are always left out, and that a reviewer's template must be defined (`packages/core/src/loop/README.md`)
- [x] T-114 [AC-1] [AC-17] [R-1] Build the line a review carries, `Instructions: <fingerprint>`, in one function, `instructionsLine`, for the gate and for what the builder is told (`packages/core/src/loop/gates.ts`, `packages/core/src/engine/describe.ts`)
- [x] T-117 [AC-12] [AC-17] [R-3] Keep refusing a review when the instructions' file was edited or deleted: the reviewer must be given the instructions as issued, which AC-12 shows (no file changes)
- [x] T-112 [AC-17] [R-4] Pass the gate only when the document carries the line `Instructions: <fingerprint>`, as the reviewer is told, and say so in what the builder is told (`packages/core/src/loop/gates.ts`, `packages/core/src/engine/describe.ts`)
- [x] T-102 [AC-17] [R-1] [R-2] Say why a review document cannot be read with `whyUnread`, so no absolute path reaches the agent, and use the one limit `MAX_FILE_READ_BYTES` for every file a gate reads (`packages/core/src/loop/gates.ts`)

### U-3 Issuing and showing the instructions

Files: `packages/core/src/engine/instructions.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/attach.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/routing.ts`, `packages/core/src/engine/run_artifacts.ts`, `packages/core/src/engine/observe.ts`, `packages/core/src/engine/README.md`, `packages/core/src/project/ci.ts`, `packages/core/src/project/gate_test.ts`, `packages/core/src/index.ts`
Depends on: U-1, U-2

- [x] T-15 [AC-19] Add `issueInstructions(ctx)`, refusing with `requireActive` where no run is live (`packages/core/src/engine/instructions.ts`)
- [x] T-16 [AC-20] Refuse when the current phase has no `reviewer`, naming the phases of the loop that have one, after `assertTurn` (`packages/core/src/engine/instructions.ts`)
- [x] T-17 [AC-21] Refuse when the specification's file cannot be read, naming the path it rendered (`packages/core/src/engine/instructions.ts`)
- [x] T-18 [AC-23] Refuse a specification longer than a named limit of 100,000 characters, stating the limit (`packages/core/src/engine/instructions.ts`)
- [x] T-19 [AC-22] Export `startCommit` from `attach.ts` and refuse when `changeSince` from that commit is empty (`packages/core/src/engine/attach.ts`, `packages/core/src/engine/instructions.ts`)
- [x] T-20 [AC-3] [AC-4] [AC-6] [AC-7] Build the data the template is rendered from: the run's id, the phase, the outputs, the specification's text, the change's text and files, and the document to write; and nothing else from the record (`packages/core/src/engine/instructions.ts`)
- [x] T-21 [AC-5] Give the template the list of files without the text when the text is longer than a named limit of 200,000 characters (`packages/core/src/engine/instructions.ts`)
- [x] T-22 [AC-8] [AC-9] Derive the fingerprint with `sha256` over `canonicalJson` of the template's hash, the phase, the specification's text and the whole change, and put it in the data (`packages/core/src/engine/instructions.ts`)
- [x] T-23 [AC-10] Add to the paths left out of the change every file lilcaddie wrote, by calling `withoutWritten`'s source of truth in `observe.ts` (`packages/core/src/engine/instructions.ts`)
- [x] T-24 [AC-1] [AC-2] [AC-11] Render with `renderArtifact`, write the file, and in one transaction emit `artifact.rendered` and insert the `artifacts` row, as `renderRunArtifact` does (`packages/core/src/engine/instructions.ts`)
- [x] T-25 [AC-12] [AC-13] Add `shownInstructions(ctx, runId)`: the text of the last instructions issued in a run, rendered again from the recorded data, or a statement that none were issued (`packages/core/src/engine/instructions.ts`)
- [x] T-26 [AC-14] [AC-16] [AC-18] Supply `instructions()` in `gateContext` from the run's record and the tree as it is, and as "nothing issued" in the three places that build a context with no run behind it (`packages/core/src/engine/advance.ts`, `packages/core/src/engine/routing.ts`, `packages/core/src/project/ci.ts`, `packages/core/src/project/gate_test.ts`)
- [x] T-27 [AC-11] Add `issueInstructions` and `shownInstructions` to `Engine`, export their types, and list the module in the engine's README (`packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/README.md`)
- [x] T-50 [AC-11] [R-7] [R-2] Extract `recordRendered` from `renderRunArtifact`: render, skip when the last render is the same and unedited, else write and record in one transaction; call it from both, with `assertTrusted` first in `issueInstructions` (`packages/core/src/engine/run_artifacts.ts`, `packages/core/src/engine/instructions.ts`)
- [x] T-51 [AC-5] [R-2] [R-4] Record at most 2,000 changed files, quoted, and a count of the rest, and the text only within 200,000 characters (`packages/core/src/engine/instructions.ts`)
- [x] T-52 [AC-10] [AC-14] [R-8] [R-3] Always leave the reviewer's document, the specification and this reviewer's earlier instructions out of the change, and pass the written files to `changeSince` once, from `writtenPaths` (`packages/core/src/engine/instructions.ts`, `packages/core/src/engine/observe.ts`)
- [x] T-53 [AC-18] [R-5] Return why the fingerprint cannot be worked out, catching only `LilCaddieError` (`packages/core/src/engine/instructions.ts`)
- [x] T-54 [R-6] Refuse in the `Engine` constructor a reviewer whose template is not defined (`packages/core/src/engine/engine.ts`)
- [x] T-55 [AC-12] [AC-13] [R-14] Find the run's last instructions from its records alone, by the shape of their data, not from the loops defined now (`packages/core/src/engine/instructions.ts`)
- [x] T-56 [AC-20] [R-21] Name, in the refusal, the phases of every loop that have a reviewer (`packages/core/src/engine/instructions.ts`)
- [x] T-57 [AC-23] [R-12] [R-19] State the specification's limit from its constant, and export no limit nothing imports (`packages/core/src/engine/instructions.ts`)
- [x] T-68 [AC-5] [R-13] Cover the untested paths R-13 names with the tests added in the tests phase (listed in tests.md); the 200,000/200,001 pair already passed, so the code needed no change for it (no file changes)
- [x] T-72 [AC-12] [AC-13] [R-1] Find the run's last instructions with one query over its artifacts and their events, by the shape of their data (`packages/core/src/engine/instructions.ts`)
- [x] T-73 [AC-5] Record the commit the work began at in the instructions' data, for the reviewer to read each difference from (`packages/core/src/engine/instructions.ts`)
- [x] T-78 [AC-23] [R-6] Count the specification's characters after making its line endings LF, each character once (`packages/core/src/engine/instructions.ts`)
- [x] T-79 [AC-12] [R-3] Cover `instructions show` from the file once the template changed, and its refusal once the file is gone too, with the tests added in the tests phase (no file changes)
- [x] T-85 [AC-12] [AC-13] [AC-14] [R-4] Find the last instructions with one query, `lastIssued`, narrowed to a template's name for the gate (`packages/core/src/engine/instructions.ts`)
- [x] T-86 [AC-12] [R-6] Cover `instructions show` with no run named and none current, with the test added in the tests phase (no file changes)
- [x] T-93 [AC-21] [R-5] Keep why a specification or review cannot be read: a missing specification is E_NOT_FOUND, any other failure E_INVALID_INPUT with its cause, and the gate names the reason (`packages/core/src/engine/instructions.ts`, `packages/core/src/loop/gates.ts`)
- [x] T-100 [AC-21] [R-5] Give each reason a specification was not read its own hint: one outside the repository is told to be put inside it, not shortened (`packages/core/src/engine/instructions.ts`)
- [x] T-103 [AC-21] [R-1] Say why a specification cannot be read with `whyUnread`, keeping the error as the cause (`packages/core/src/engine/instructions.ts`)
- [x] T-116 [AC-11] [R-5] Type the recorded data by the schema it is read back through, the run and the start commit included (`packages/core/src/engine/instructions.ts`)
- [x] T-113 [AC-9] [AC-11] [R-3] Say that asking again with nothing changed records nothing only within the same visit, in the code's comment and the guide (`packages/core/src/engine/instructions.ts`, `docs/GUIDE.md`)
- [x] T-105 [AC-14] [R-4] Keep the reviewer's template in the run's pinned templates, now held by a test (no file changes)

### U-4 The tool an agent calls

Files: `apps/mcp/src/server.ts`, `apps/mcp/README.md`
Depends on: U-3

- [x] T-28 [AC-1] [AC-2] [AC-8] Register `instructions_issue`, answering with the file's path, the fingerprint and the one sentence to give the reviewing session (`apps/mcp/src/server.ts`)
- [x] T-29 [AC-24] List the tool in the server's README (`apps/mcp/README.md`)
- [x] T-58 [AC-1] [R-12] [R-15] Answer with `describeIssued`, and count thirty tools in the README (`apps/mcp/src/server.ts`, `apps/mcp/README.md`)

### U-5 The commands

Files: `apps/cli/src/commands/record.ts`, `apps/cli/src/commands/README.md`
Depends on: U-3

- [x] T-30 [AC-1] [AC-2] Add `lilcaddie instructions issue`, the same operation as the tool, for a session with no lilcaddie tools (`apps/cli/src/commands/record.ts`)
- [x] T-31 [AC-12] [AC-13] Add `lilcaddie instructions show [--run <id>]`, printing the text last issued or saying none were (`apps/cli/src/commands/record.ts`)
- [x] T-32 [AC-12] List both commands in the commands README (`apps/cli/src/commands/README.md`)
- [x] T-59 [AC-1] [R-12] Print `describeIssued` from `instructions issue` (`apps/cli/src/commands/record.ts`)

### U-6 The feature flow

Files: `packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/feature-specs.cjs`, `packages/harness/flows/feature`
Depends on: U-2, U-3

- [x] T-33 [AC-1] [AC-14] Give the feature flow's `review` phase a `reviewer` and the `instructed` gate, in the feature flow's phase list and not in `reviewLoop`, which other flows call (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-34 [AC-2] [AC-15] Give the feature flow's `audit` phase a `reviewer` and the `instructed` gate, in the feature flow's phase list and not in `auditLoop` (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-35 [AC-3] [AC-4] [AC-5] [AC-6] [AC-7] [AC-8] Generate the review's instructions template from the review skill's own passes, rules and document form, with the specification and the change marked as material to judge (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-36 [AC-3] [AC-4] [AC-5] [AC-6] [AC-7] [AC-8] Generate the audit's instructions template from the audit skill's own steps, rules and document form, judging each criterion against the change (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-37 [AC-24] Rewrite the review skill's steps: ask for the instructions, pass them unchanged to a session that has not seen the work, then set the verdict the document gives (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-38 [AC-25] Rewrite the audit skill's steps the same way (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-39 [AC-24] [AC-25] Regenerate the feature flow with `pnpm --filter @lilcaddie/harness flows:generate` (`packages/harness/flows/feature`)
- [x] T-60 [AC-6] [R-9] Put the specification and the change, the file list included, inside tags that carry the fingerprint, and show the count of files not listed (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-61 [AC-24] [R-10] Word the review skill's later-visit step for a handed-over review (ask for the instructions again), and drop the STOP item about obtaining the diff (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-62 [AC-25] [R-11] Keep in the builder's audit the check that every Critical and Important finding in `review.md` is resolved (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-63 [R-20] Make every replacement and removal in the reviewer's text throw when its source line is not found (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-64 [AC-24] [AC-25] Regenerate the feature flow (`packages/harness/flows/feature`)
- [x] T-74 [AC-5] Tell the reviewer the commit the work began at, and to read each difference with `git diff` from it, when the change is too long to hold, and regenerate the flow (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/feature`)
- [x] T-80 [AC-5] [R-1] Name the start commit in the command that lists the files left off the list, and regenerate the flow (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/feature`)
- [x] T-106 [AC-5] [R-1] Tell the reviewer, when there is no text, that the change is too long to hold or git did not give it, and regenerate the flow (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/feature`)
- [x] T-108 [AC-24] [AC-25] [R-3] Describe the feature flow's review and audit skills as a fresh session working from lilcaddie's instructions, which hold only the specification and the change, leaving the other flows' descriptions as they were (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/feature`)

### U-7 What people are told

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/viewer/src/docs/sections/use.ts`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `site/index.html`
Depends on: U-4, U-5, U-6

- [x] T-40 [AC-12] Say in the guide what the review and audit of a feature run are now held to, what lilcaddie cannot see, and how to read what a reviewer was told (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-41 [AC-12] Add the tool and the two commands to the viewer's guide sections (`packages/viewer/src/docs/sections/use.ts`, `packages/viewer/src/docs/sections/commands.ts`)
- [x] T-42 [AC-12] Regenerate the site's guide with `pnpm --filter @lilcaddie/viewer docs:site` (`site/docs.html`)
- [x] T-65 [AC-12] [R-14] [R-17] Describe the review and audit as they are, without "now" or "no longer", and say when `instructions show` can print them (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-66 [R-15] Count thirty tools wherever the tools are counted, and regenerate the site's guide (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `site/index.html`)
- [x] T-67 [AC-1] [AC-2] [R-22] Keep AC-1 and AC-2 as written: the instructions are returned as a file whose path is answered, recorded as a decision during the build (no file changes)
- [x] T-75 [AC-1] [AC-2] [R-6] Amend AC-1 and AC-2: the instructions are written to a file whose path and fingerprint are returned (`docs/features/review-prompt/spec.md`)
- [x] T-81 [AC-4] [R-5] Keep the instructions' LF line endings, as decided during the build, and say in the guide that a change to line endings alone does not show in their text (`docs/GUIDE.md`)
- [x] T-87 [AC-15] [R-1] Amend the specification's non-goal, as the owner chose: the final audit judges each criterion against the change alone (`docs/features/review-prompt/spec.md`)
- [x] T-88 [AC-4] [R-7] Keep the LF line endings, as decided after the third review (no file changes)
- [x] T-94 [R-6] Say in the architecture which files lilcaddie wrote are left out of the change (`docs/ARCHITECTURE.md`)
