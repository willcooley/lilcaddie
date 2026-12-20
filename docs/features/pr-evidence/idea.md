# Gate evidence on the pull request

## Problem

lilcaddie records which checks it ran on a piece of work, what each found, what was set aside and by whom, and who approved. All of that stays on the machine the work was done on, in the record and on the local dashboard. The person who decides whether the change is merged decides on the pull request, and sees none of it there: the pull request does not say that lilcaddie judged the work, at which commit, or what it left unchecked. A competitive review on 2026-12-18 found that the tools nearest lilcaddie put their verdict on the pull request as a comment and a status, and it quoted a survey of 377 engineers and leaders in which 68% said reviewers do not consistently know which changes need closer scrutiny. lilcaddie's own roadmap lists a comment on the pull request as not built.

## Who it is for

The reviewer of a pull request, who wants to know in a minute what was checked by a tool and not by an agent's word, what was set aside, and what is still theirs to look at. And the owner of a repository, who wants to make "lilcaddie's checks passed at this commit" a condition of merging without opening another page.

## Success looks like

- A pull request for work done in a run carries one comment from lilcaddie that says which checks ran and at which commit, which passed and which failed, what was set aside and by whom, who approved, and what was not checked.
- When the work is judged again, that same comment changes. A second comment is never added.
- The commit carries one status from lilcaddie that a repository's merge rule can require.
- The comment gives the fingerprint of the record it was written from, so a person who holds the record can confirm the comment describes it.
- Nothing is posted unless a person asked for it, and nothing that looks like a secret appears in what is posted.

## Out of scope

- Approving, merging or closing a pull request. lilcaddie reports; a person decides.
- Comments on lines of the change, or any review of the code itself.
- Hosts other than GitHub.
- The same summary on a ticket in an outside tracker.
- A signed statement of the evidence in a standard format for other tools to verify.
- Changing which checks a run makes, or what counts as passing.
- Any new outside package.
