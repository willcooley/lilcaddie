# The run's record travels with its commits — architecture

## Approach

Three small parts, each behind a command a person runs. **Claiming** is a
step in git's own commit-message hook that appends `LilCaddie-Run: <run-id>`
while a run is live. **Attaching** takes a completed run, records the commits
made since it started in one new ledger event, exports the bundle lilcaddie
already has, and stores it as a git object under
`refs/lilcaddie/runs/<run-id>`. **Checking** reads the claims in a range of
commits, reads each claimed run's record from its ref, and passes it through
the existing `parseBundle` and `verifyBundle`. All git calls live in one new
file and follow the rules of the calls that exist: the safe options, no
inherited `GIT_*` variables, the filter overrides, a timeout, no shell.

## Components

- `packages/core/src/orchestrator/git_record.ts` — the git calls: `commitsSince`, `writeRecord`, `readRecord`, `claimsIn`. New.
- `packages/core/src/store/ledger.ts` — the event kind `run.attached`. Changed.
- `packages/core/src/engine/attach.ts` — `attachRun`. New.
- `packages/core/src/engine/claims.ts` — `verifyClaims` and its outcomes. New.
- `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts` — two methods; exports. Changed.
- `packages/harness/src/git_claim.ts` — `installClaimStep`, `uninstallClaimStep`, `addClaim`. New.
- `packages/harness/src/index.ts` — exports. Changed.
- `apps/cli/src/commands/claim.ts` — `claim on`, `claim off`, `claim add`. New.
- `apps/cli/src/commands/bundle.ts` — `bundle attach`, `bundle check`. Changed: the three commands it has are untouched.
- `apps/cli/src/cli.ts`, `apps/cli/src/json.ts` — registration; the JSON kind. Changed.
- The tests of each, beside it, are written in the tests phase: `git_record.test.ts`, `attach.test.ts`, `claims.test.ts`, `git_claim.test.ts`, `cli_claim.test.ts`, `cli_attach.test.ts`.

## File placement

- `packages/core/src/orchestrator/git_record.ts` — used by: the engine, within `core`. Kind: source. Role: git calls under the safety rules. Copies: `packages/core/src/orchestrator/git_copy.ts`, beside it.
- `packages/core/src/orchestrator/git_record.test.ts` — used by: the test run. Kind: test. Role: tests of the file beside it. Copies: `packages/core/src/orchestrator/git_copy.test.ts`.
- `packages/core/src/engine/attach.ts` — used by: `engine.ts` only. Kind: source. Role: one engine operation in its own file. Copies: `packages/core/src/engine/bundle.ts`.
- `packages/core/src/engine/attach.test.ts` — used by: the test run. Kind: test. Copies: `packages/core/src/engine/bundle.test.ts`.
- `packages/core/src/engine/claims.ts` — used by: `engine.ts` only. Kind: source. Role: one engine read in its own file. Copies: `packages/core/src/engine/bundle.ts`.
- `packages/core/src/engine/claims.test.ts` — used by: the test run. Kind: test. Copies: `packages/core/src/engine/bundle.test.ts`.
- `packages/harness/src/git_claim.ts` — used by: the command line. Kind: source. Role: installs and removes a hook, keeping what was there. Copies: `packages/harness/src/install.ts`.
- `packages/harness/src/git_claim.test.ts` — used by: the test run. Kind: test. Copies: `packages/harness/src/install.test.ts`.
- `apps/cli/src/commands/claim.ts` — used by: `apps/cli/src/cli.ts` only. Kind: source. Role: a group of commands. Copies: `apps/cli/src/commands/checkout.ts`.
- `apps/cli/src/cli_claim.test.ts` — used by: the test run. Kind: test. Copies: `apps/cli/src/cli_checkout.test.ts`.
- `apps/cli/src/cli_attach.test.ts` — used by: the test run. Kind: test. Copies: `apps/cli/src/cli_ci.test.ts`.

## Data flow

Claiming:

1. A person runs `lilcaddie claim on`. An agent is refused by `humanOnly` in the command line, the one place that judges the caller. `installClaimStep` finds git's hooks folder by asking git (`rev-parse --git-path hooks`). Where that folder is not inside the repository's git folder (`core.hooksPath` pointing at a tracked folder, as Husky sets it), it refuses and writes nothing: a step there would put one machine's path into the branch. The refusal's hint gives the one line to add to the repository's own hook. Otherwise it moves a `prepare-commit-msg` that is not lilcaddie's to `prepare-commit-msg.before-lilcaddie`, and writes its own: a few lines of shell that run the kept file if there is one, then this lilcaddie by its full command (the one `hooks install` writes, or the one `--command` names), each word quoted for the shell git runs hooks with, followed by `claim add "$1"`, and always exit 0. In a git worktree the hooks folder is the one every worktree shares.
2. Someone commits, a person or an agent: `claim add` is anyone's, and leaves no line in the activity record. Git runs the step with the message file's name. `claim add` reads that argument, which is outside data: the one place that checks it is `addClaim`, which accepts only a path inside the repository's git folder and a file of at most 1 megabyte, and otherwise does nothing. With a live run it appends the line unless the same line is already there.
3. Any failure in `claim add` is caught there and the command exits 0: a hook fails open.

Attaching:

4. A person runs `lilcaddie bundle attach <run-id>`; an agent is refused by `humanOnly`. The id is outside data, checked by `parseId` in the command.
5. `attachRun` reads the run and refuses one that is not completed. It asks `commitsSince` for the commits from the run's starting commit to `HEAD`: at most 500, the 501st refuses the whole attach. A run with no starting commit names none.
6. One `store.write` appends `run.attached` with those commit ids. Two attaches at once each append their own event; the later record simply holds both, and the last one is the one read.
7. `exportBundle` builds the bundle; its canonical JSON is given to `writeRecord`, which refuses behind the sandbox's runner, stores the text with `git hash-object -w --stdin` and points the ref at it with `git update-ref`. If the git write fails after the event was appended, the record in the store is still whole and the attach is simply run again.
8. The command prints `git push <remote> 'refs/lilcaddie/runs/*:refs/lilcaddie/runs/*'` and pushes nothing.

Checking:

9. Anyone runs `lilcaddie bundle check <range> [--strict] [--json]`. The command is unrecorded, so it leaves no line in the activity record, and nothing below writes to the store or to git. The range is outside data: `claimsIn` is the one place that checks it, by asking git to resolve it (`rev-list --count`), refusing what git cannot resolve and anything past 1,000 commits, before any message is read. It never reaches a shell, and is passed after `--end-of-options`.
10. `claimsIn` reads each commit's message (bounded by git's buffer limit) and returns, per commit, the run ids matched by one anchored pattern, each through `parseId`.
11. For each distinct run id, `readRecord` asks git for the object's size before reading it: over 32 megabytes (`MAX_BUNDLE_BYTES`) is `invalid`, no ref is `missing`. The text is outside data: `parseBundle` is the one place that checks it. Then `verifyBundle` with the project's approvers, the bundle's own run id against the claimed one, its status, and the commits of its last `run.attached` event.
12. Each claimed commit gets one outcome; the command prints them and chooses the exit code. Nothing is written anywhere.

## Decisions

- **D-1** Use OPT-1: a line in the commit message, `LilCaddie-Run: <run-id>`, and the record under `refs/lilcaddie/runs/<run-id>`, holding a bundle in the format it already has. Why: one run, one record, many commits pointing at it; the bundle and its verification are reused unchanged. Reversible: no. Commits pushed with the line keep it, and others may come to read the ref.
- **D-2** Add the line with a step in git's `prepare-commit-msg` hook, installed and removed only by a person, keeping a hook that was there. Why: it reaches every client, `--no-verify` does not skip it, and a rule that must hold belongs in a hook and not in a request to the agent. Reversible: yes, `claim off`. It is the first time lilcaddie puts anything in `.git/hooks`, so the owner should see it.
- **D-3** A second and third git write (`hash-object -w`, `update-ref`), human-only and refused behind the sandbox's runner, with the ref name built only from a parsed run id. Why: there is no other way to keep an object in the history; the limits copy the one write that exists. Reversible: yes.
- **D-4** Bind a claim to its record by having the record name the run's commits in a new event, `run.attached`, appended at attach. Why: without it a commit could claim any run that verifies. A new kind does not change the `events` table. Reversible: yes for the code; events written stay.
- **D-5** A commit the record does not name is `unnamed`, which fails only with `--strict`. Why: rebases and squashes change commit ids, and failing every rewritten commit by default would make the check unusable on most code hosts. Reversible: yes, a default.
- **D-6** Checking is its own command, `bundle check`, and `lilcaddie ci` is left as it is. Why: `ci` judges a change with gates and deliberately reads no record; a CI job calls both. Reversible: yes.

## Alternatives rejected

- OPT-2, git notes: rejected because a note belongs to one commit and a run spans many, and following a rewritten commit needs git configured in every clone.
- OPT-3, a file on the branch: rejected because it adds files to the branch and megabytes to every working tree, which the idea rules out.
- Asking the agent to add the line: rejected under D-2.
- Pushing for the person: rejected; the spec has lilcaddie print the command only.
