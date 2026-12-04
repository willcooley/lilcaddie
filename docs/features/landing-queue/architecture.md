# Land the branches finished work came back on — architecture

## Approach

A landing is one function, `landBranches`, that a human-only command calls.
It checks everything before it makes anything, makes one detached scratch
worktree of the base under the system's temporary folder, and from then on
works only there: it merges candidates, runs the gates of one loop as the
person's own trusted checkout defines them, and puts the worktree back on
the base between combinations. The search for which candidates hold is a
separate function with no git in it, given the judgement as a function. The
only ref a landing ever writes is the landing branch, made at the end, at
the very commit whose judgement passed; the scratch worktree is removed in
a `finally`. Nothing is kept in the store.

## Components

- `packages/core/src/project/landing_plan.ts` — `holdingCandidates`, `MAX_LANDING_CANDIDATES`, `MAX_LANDING_JUDGEMENTS`: which combinations to judge. New.
- `packages/core/src/project/landing_plan.test.ts` — its tests. New.
- `packages/core/src/project/landing.ts` — `landBranches`, `finishedWorkBranches`: one landing from its checks to its clean-up. New.
- `packages/core/src/project/landing.test.ts` — its tests, on real repositories. New.
- `packages/core/src/orchestrator/worktree.ts` — `gitWrite`, `branchCommit`, `addScratchWorktree`, `removeScratchWorktree`, `mergeInto`, `resetScratch`, `createBranch`. Changed. `addWorktree` accepts what it accepts today and returns the same results; `worktree_safety.test.ts` holds it to that.
- `packages/core/src/project/ci.ts` — `judgeFolder`, taken out of `judgeChange`. Changed. `judgeChange` accepts every input it accepts today and returns the same verdicts; `apps/cli/src/cli_ci.test.ts`, which tests it through the command line, holds it to that.
- `packages/core/src/index.ts`, `packages/core/src/project/README.md` — exports, the folder's description. Changed.
- `apps/cli/src/commands/land.ts` — the command `lilcaddie land`. New.
- `apps/cli/src/cli_land.test.ts` — its tests. New.
- `apps/cli/src/cli.ts`, `apps/cli/src/json.ts` — registration with the human-only commands, the JSON kind `landing`. Changed.
- `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html` — documents. Changed.

## File placement

- `packages/core/src/project/landing_plan.ts` — used by: `landing.ts` only, in the same folder. Kind: source. Role: a calculation with no input or output of its own. Copies: `packages/core/src/project/drive.ts`'s `driveRecovery`, a pure decision beside the code that acts on it; named `<thing>_<part>.ts` like `packages/core/src/orchestrator/git_copy.ts`.
- `packages/core/src/project/landing_plan.test.ts` — used by: the test run. Kind: test. Role: tests of the file beside it. Copies: `packages/core/src/project/drive.test.ts`.
- `packages/core/src/project/landing.ts` — used by: the command line, through the index. Kind: source. Role: something done to a whole project from outside a run. Copies: `packages/core/src/project/ci.ts`.
- `packages/core/src/project/landing.test.ts` — used by: the test run. Kind: test. Role: tests of the file beside it, with git from `@lilcaddie/testing`. Copies: `packages/core/src/project/drive.test.ts`.
- `apps/cli/src/commands/land.ts` — used by: `apps/cli/src/cli.ts` only. Kind: source. Role: a command. Copies: `apps/cli/src/commands/ci.ts`.
- `apps/cli/src/cli_land.test.ts` — used by: the test run. Kind: test. Role: tests of one command through the command line. Copies: `apps/cli/src/cli_ci.test.ts`.

## Data flow

1. A person runs `lilcaddie land <branch>… --onto <base> --loop <loop> [--prepare <command>] [--from-queue] [--json]`. The command line refuses it for an agent with the other human-only commands, and `landBranches` refuses again inside an agent's process or behind the sandbox's runner. Those two are the places that decide whether this caller may act; there is no record to own, since a landing reads and writes only the repository it is run in.
2. The names are outside data. `landBranches` is the one place that checks their number: 1 to 12, none twice. `branchCommit` in `worktree.ts` is the one place that checks each name: git's own `check-ref-format --branch`, no leading `-`, and it must resolve as `refs/heads/<name>`. The loop's name is checked against the loaded project's loops. The preparing command is the person's own text and is run as they wrote it, as a `command` gate's is.
3. With `--from-queue`, `finishedWorkBranches` reads the work marked done (`listWork`), oldest first, and keeps the first 12 whose branch exists; it asks `listWork` for every status with the most it lists (`MAX_LISTED`), so work older than that page is not seen, and stops at 12 branches.
4. Before anything is made: the checkout's definitions must be trusted (`trustProblem`) and the same as the base's (`changedFromRef` with `DEFINITION_PATHS`); the landing branch's name, `landing/<time>`, must not exist. A candidate whose definitions differ from the base's (`git diff` of `DEFINITION_PATHS` between the two commits) ends the landing here, named, with nothing made.
5. `addScratchWorktree` makes a detached worktree of the base's commit in a new folder from `fs.mkdtempSync` under the system's temporary folder. From here to the end is inside one `try` whose `finally` calls `removeScratchWorktree`.
6. The preparing command, if given, runs once in the scratch worktree (`execCommandHere`, with its timeout). The base alone is judged with `judgeFolder`: the person's project and loop, the scratch worktree as the folder. A failure of either ends the landing with nothing made.
7. `holdingCandidates` is given the candidates and a judgement. Each judgement: `resetScratch` to the base, `mergeInto` for each candidate of the combination in order (a conflict aborts that merge and sets the candidate aside as `conflicts`, once, for the rest of the landing), then `judgeFolder`. A pass remembers the commit. At most 2N + 2 judgements in all, counting the base's; the search stops with what holds when the limit is reached. Each judgement's gates carry their own timeouts.
8. If any candidates hold, `createBranch` makes `landing/<time>` at the remembered commit: the tree that was judged, not one built again. Two landings at the same moment each work in a folder of their own and write a branch of a different name; if the names collide, `git branch` refuses the second, since it is a create and never a move.
9. `removeScratchWorktree` runs. The result goes back: the base, the landing branch or none, each candidate with `landed`, `conflicts`, or `fails-gates` (with the gates' names), the number of judgements, the time.
10. The command prints it, or prints it as one versioned document (`printJson`, kind `landing`), and exits 0 only when every candidate landed.

## Decisions

- **D-1** Use OPT-1: batch the candidates, judge once, and split a failing batch in halves. Why: one judgement when all is well, where one at a time costs one per candidate; it needs nothing lilcaddie does not have. Reversible: yes, one module.
- **D-2** lilcaddie makes merge commits, in a scratch worktree, and writes one new branch; it never moves the base, a candidate, or the person's checkout. Why: the feature is a landing, which cannot be had without merging; keeping it to a branch of its own name leaves the line people build on to the person, who fast-forwards to it. It is the first time lilcaddie merges, so it is recorded for the owner to see. Reversible: yes; the command can be removed and a landing branch deleted.
- **D-3** The gates are the ones the person's trusted checkout defines, run in the scratch worktree, and the landing refuses unless they are the base's. Why: a scratch worktree need not hold `.lilcaddie/` (this repository ignores it), so loading the project from it, as `judgeChange` does, would find nothing; and gates taken from a candidate would let a branch pass its own judgement. Reversible: yes.
- **D-4** The landing's two files sit in `packages/core/src/project/`, not in `orchestrator/` as the impact analysis listed them. Why: `project/ci.ts` already imports `orchestrator/worktree.ts`, and a landing in `orchestrator/` that called `judgeFolder` would close a circle between the two folders; `project/` is where `ci.ts`, `drive.ts` and `tune.ts`, the other things done to a whole project, sit. The plan's task lines are changed to match. Reversible: yes.
- **D-5** A landing is not recorded in the store. Why: no criterion asks for it, and a record would need a new event kind, which is the most expensive thing here to change. Reversible: yes; an event can be added later.

## Alternatives rejected

- OPT-2, one at a time: rejected because it judges once per candidate when everything passes, and a judgement here is the whole test run; it stays the fallback inside OPT-1, which ends in single candidates when a batch fails.
- OPT-3, the code host's merge queue: rejected because the work this is for sits in local branches with no pull request, and it would make a code host a requirement; where pull requests exist, the `pr-ready` gate is the answer.
- Building the landing on a named temporary branch: rejected because a failure could leave it behind; a detached worktree leaves no ref.
- Fast-forwarding the base when everything passes, as Bors does: rejected as a non-goal of the spec.
