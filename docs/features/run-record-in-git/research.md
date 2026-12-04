# The run's record travels with its commits — research

## Question

Where in a git repository should a run's record be kept so that it travels
with the history, and how should a commit point at it?

## Options

Each is built with git's own plumbing and what the repository has; none adds
a dependency. The two tools named are examples of an approach, not packages
to install.

- **OPT-1** A line in the commit's message names the run, and the record is a git object under a ref of lilcaddie's own, `refs/lilcaddie/runs/<run-id>`. No new dependency. This is how Entire's CLI links a checkpoint to a commit: a trailer in the message and refs of its own, pushed beside the code.
- **OPT-2** Git notes: the record, or a pointer to it, is a note on each commit under a notes ref of lilcaddie's own. No new dependency. This is the Git AI standard, which keeps authorship logs under `refs/notes/ai` and never in the default notes ref.
- **OPT-3** The record is a file committed on the branch, beside the code. No new dependency. Nothing found does this; it is the plainest thing that could work.

## Comparison

| Option                   | Weekly downloads | Stars                         | Last release        | Licence    | Fits our code?                                                                                                                                                                | Cost of leaving later                                         |
| ------------------------ | ---------------- | ----------------------------- | ------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| OPT-1 (as in Entire CLI) | n/a: an approach | 5,382 (entireio/cli)          | v0.13.6, 2026-12-02 | MIT        | yes: one record per run is what a bundle already is; a ref per run id; the claim survives in the message through cherry-picks                                                 | medium: the line and the ref name become a format others read |
| OPT-2 (as in Git AI)     | n/a              | 3,035 (git-ai-project/git-ai) | v1.7.7, 2026-11-30  | Apache-2.0 | partly: a note belongs to one commit id, and a run spans many; a rewritten commit loses its note unless git is configured to carry it, which the standard spends a chapter on | medium: a notes ref is as public as any ref                   |
| OPT-3                    | n/a              | n/a                           | n/a                 | n/a        | no: it adds files to the branch (the idea rules that out), and a record of megabytes in every clone's working tree                                                            | low                                                           |

What was learned about the mechanics:

- Git's `prepare-commit-msg` hook edits the message file in place, is given the file's name, and is **not** skipped by `--no-verify`; a non-zero exit aborts the commit. So a claim added there reaches commits made by any client, and the hook must never exit non-zero.
- Refs outside `refs/heads` and `refs/tags` are not pushed or fetched by default; each needs a refspec. Both tools above ask the user to push theirs. That matches the idea: lilcaddie prints the command and a person pushes.
- Notes are read from `refs/notes/commits` unless told otherwise, and following a rewrite depends on `notes.rewriteRef` being set.
- Entire's README says it "never adds commits to your branch" and stores checkpoints as their own refs; Git AI's standard says implementations must not use the default notes ref.

## Recommendation

OPT-1. A run is one thing with one record, and many commits point at it; a
line in each message and one ref for the run says exactly that, and reuses
the bundle unchanged. From OPT-2 it is worth taking the rule that a tool
keeps to a namespace of its own.

What would change this recommendation: a need to attach something to a
single commit rather than a run (then a note fits), or a code host that
strips lines from messages on merge.

Not found out: how GitHub's squash merge places the lines of the squashed
commits' messages; whether any harness's own commit step skips git's
message hook; how large refs of this kind grow in a busy repository.

## Sources

- https://github.com/entireio/cli (README) — the `Entire-Checkpoint` trailer, checkpoints stored as their own refs and pushed beside the code, no commits added to the branch. Read on 2026-12-03.
- https://github.com/entireio/cli — stars, licence, latest release (GitHub API). Read on 2026-12-03.
- https://github.com/git-ai-project/git-ai/blob/main/specs/git_ai_standard_v3.0.0.md — notes under `refs/notes/ai`, never the default ref; the rules for rebase and squash. Read on 2026-12-03.
- https://github.com/git-ai-project/git-ai — stars, licence, latest release (GitHub API). Read on 2026-12-03.
- https://github.com/git/git/blob/master/Documentation/githooks.adoc — `prepare-commit-msg`: its parameters, that `--no-verify` does not skip it, that a non-zero exit aborts the commit. Read on 2026-12-03.
- https://github.com/git/git/blob/master/Documentation/git-notes.adoc — the default notes ref and `notes.rewriteRef`. Read on 2026-12-03.
