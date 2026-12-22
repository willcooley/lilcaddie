# A refused git command says what it would have thrown away

## What changes

The pre-tool hook already refuses a git command that throws working-tree
changes away (`reset --hard`, `checkout --`, `restore`, `clean -f`, `stash`,
`switch --discard-changes`) while another session holds the checkout or
another agent has files reserved. Its refusal now also says what the command
would have taken: how many files, and the first five names.

- It is measured only when the command is refused, by asking git questions
  that change nothing (`git diff --name-only`, `git ls-files --others`,
  `git clean -n`), with the repository's own filter programs switched off.
- Each question may take two seconds, and at most two are asked.
- Where it cannot be told, the command is still refused and the message says
  it was not measured. That is so outside a git repository, when git fails or
  is too slow, when the line moves to another folder first (`cd`, `git -C`),
  and for options or shell expansions the guard does not read.
- What is refused, and when, does not change.

Files: `packages/harness/src/shell_guard.ts` and its test,
`packages/core/src/orchestrator/git_copy.ts` (a time limit a caller can set)
and its test, `packages/core/src/index.ts`, `docs/GUIDE.md`,
`packages/harness/README.md`.

Not in this change: judging a command in the folder it really runs in, and
force pushes. Both are in work item w_mxyx9ed785d252.

## Why

An agent told only "this was not run" cannot tell the person what was at
stake, and the person cannot tell whether the refusal mattered. The idea is
from `blast-radius` in github.com/anthropics/claude-code-playground; no code
is taken from it.

## Done when

- AC-1: A refused `git reset --hard` names the number of tracked files with
  uncommitted changes, staged ones included, and does not count untracked files.
- AC-2: With more than five files, the first five are named and the rest are
  given as a number.
- AC-3: A refused `git checkout -- <folder>` or `git restore <folder>` counts
  only files under that folder, and does not count a file whose changes are
  all staged.
- AC-4: A refused `git clean` counts the untracked files and folders it would
  delete, honours `-d` and `-x`, and deletes nothing.
- AC-5: A refused `git stash -u` counts untracked files as well as changed ones.
- AC-6: Where there is nothing to lose, the refusal says so.
- AC-7: Outside a git repository, after a `cd`, with `git -C`, and with a
  shell expansion or an option the guard does not read, the command is still
  refused and the message says what it would have taken was not measured.
- AC-8: Measuring starts no filter program the repository's configuration names.
- AC-9: `runGit` stops a git command that outlasts the time limit it is given
  and reports it as failed.
