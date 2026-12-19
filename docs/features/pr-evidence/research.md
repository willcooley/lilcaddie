# Gate evidence on the pull request — research

## Question

By what means should lilcaddie write to GitHub: one comment on a pull request whose text it replaces on later posts (asked for on a developer's machine), and one commit status under a fixed name (asked for in a CI job)? The comment can be up to 60,000 characters and must not travel on a shell command line. The specification rules out a new outside package; the options that need one are listed so the choice is made against evidence.

Everything below was read from the live pages on 2026-12-18. Where a page could not be opened or did not say, this says "not found".

## Options

### OPT-1: the `gh` command-line program, no new dependency

- **Comment, short form.** `gh pr comment` takes the text from a file with `--body-file`, and from standard input when the file is `-`. `--edit-last` edits the most recent comment of the signed-in user on that pull request, and `--create-if-none` (valid only with `--edit-last`) makes one when there is none. "Last" is the user's last comment of any kind, not lilcaddie's: if the person wrote a comment of their own after the evidence, `--edit-last` would overwrite that one. It cannot meet AC-9 and AC-10 by itself.
- **Comment, exact form.** `gh api` reaches any REST endpoint. `{owner}` and `{repo}` are filled in from the checkout or `GH_REPO`. List the pull request's comments (`repos/{owner}/{repo}/issues/<number>/comments`, with `--paginate`, and `--slurp` to get one array), find the one whose text holds the hidden marker, then `PATCH repos/{owner}/{repo}/issues/comments/<id>`, or `POST` to the list address when none is found. The text is passed off the command line: `-F body=@<file>` reads a field from a file and `@-` from standard input; `--input <file>` (or `-`) sends a whole JSON request body. `-F` converts values that look like numbers, `true`, `false` or `null`, so `--input` with a JSON body is the safer of the two.
- **Status.** `gh api repos/{owner}/{repo}/statuses/<sha>` with `state` (`success`, `failure`, `error`, `pending`), `context`, `description`, `target_url`. Adding a field makes the request a `POST`.
- **Signing in.** On a developer's machine `gh auth login` runs a browser flow and keeps the token in the system's credential store. `GH_TOKEN`, then `GITHUB_TOKEN`, are used before stored credentials, which is how a CI job signs in (`GH_TOKEN: ${{ github.token }}` in the step's `env`). `GH_PROMPT_DISABLED` turns prompts off.
- **Exit codes.** 0 success, 1 failure, 2 cancelled, 4 authentication required; a command may add its own. The words printed when not signed in: not found on the manual pages.
- **Fit.** The repository already depends on `gh` for reads, so no new program is asked of the user. Typed code would run it without a shell through `resolveProgram`, as it runs git. GitHub hosted runners are expected to have `gh`; a self-hosted runner may not.

### OPT-2: GitHub's REST API with Node's built-in `fetch`, no new dependency

- **Endpoints.** List: `GET /repos/{owner}/{repo}/issues/{issue_number}/comments` (up to 100 a page). Create: `POST` to the same address. Replace: `PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}`. A pull request is an issue for these. Status: `POST /repos/{owner}/{repo}/statuses/{sha}`.
- **Limits.** Comment length: GitHub's reference does not state one. The figure of 65,536 characters comes from the error text people report, a community thread and the source of a widely used action; other people in that thread report longer comments succeeding, and whether it counts characters or bytes is not settled. Status `description`: no limit in the reference; outside projects report rejections above about 140 characters. At most 1,000 statuses for one commit and context. Rate: 5,000 requests an hour for a signed-in user, 1,000 an hour per repository for the Actions token; creating content is further limited to about 80 a minute and 500 an hour. A limit answers 403 or 429.
- **Permissions.** The comment endpoints need Issues or Pull requests, write. The status endpoint needs Commit statuses, write (push access). In a workflow these are `pull-requests: write` or `issues: write`, and `statuses: write`, under `permissions:`.
- **Forks.** For a `pull_request` run from a fork, write permissions of the Actions token become read-only unless the repository's setting to send write tokens is on. So a status cannot be set, by any option, from such a run with the default token.
- **Fit.** `fetch` with a timeout and `redirect: 'error'` is already used once (`packages/core/src/project/notify.ts`), and tests replace `fetch`. But on a developer's machine there is no token to read: the person's `gh` sign-in sits in the credential store, so lilcaddie would need a token in an environment variable, or to ask `gh auth token` for one. It would also have to work out the owner, repository and API host itself, which `gh` does today.

### OPT-3: the `@octokit/rest` package (or `octokit`)

- `@octokit/rest`: name confirmed in the npm registry; 30,492,948 downloads in the week to 2026-12-17; latest release v22.0.1, published 2025-10-31; MIT; repository `octokit/rest.js`, 669 stars, not archived, last pushed to on 2026-12-18. It brings four `@octokit` packages with it.
- `octokit` (the all-in-one): 4,191,414 downloads in the same week; latest release v5.0.7, published 2026-12-02; MIT; repository `octokit/octokit.js`, 7,887 stars, not archived. Eleven direct dependencies.
- Both are widely used and maintained. Either gives typed calls and paging for three endpoints, and still needs a token from somewhere, as OPT-2 does. The specification's non-goals exclude it.

### OPT-4: leave it to the CI platform

A workflow step posts the Markdown file `lilcaddie ci --summary <file>` already writes.

- `marocchino/sticky-pull-request-comment`: 667 stars, v4.0.2 published 2026-12-15, MIT. Takes a file path; needs `pull-requests: write`.
- `peter-evans/create-or-update-comment`: 939 stars, v5.0.0 published 2025-10-02, MIT. Takes `body-path` and a `comment-id`; finding the comment is a second action (`find-comment`). Its page says it fails on `pull_request` runs from forks.
- `actions/github-script`: 5,074 stars, v9.0.0 published 2026-04-09, MIT. Hands a script a signed-in client; can set a status too.
- Covers GitHub Actions only, and only the CI side: the specification puts the comment on the machine that holds the run's record, which no workflow step can read. Each adds an outside action to the workflow, to be pinned by commit hash and reviewed. Weekly use of an action: not found (no such figure is published).

### Facts that hold for every option

- **Status or check run.** A branch rule can require either a commit status or a check. Creating a check run is for GitHub Apps; a signed-in user or OAuth app cannot. The Actions token can be given `checks: write`, but GitHub's troubleshooting page warns that a check made with that token through the API can stay "Expected" although it passed, and advises a commit status instead. A commit status needs only push access, so a person's sign-in and the Actions token both work. The specification's choice of a status holds.
- **What a required status needs.** It must have passed in the repository in the last seven days to be selectable, must pass on the newest commit of the pull request, and blocks the merge while unreported. A rule can name the app expected to set it; a status set by anyone else is then refused.
- **Finding the comment again.** The sticky-comment action appends a hidden HTML comment (`<!-- … -->` holding a fixed phrase and a header) to the text, and treats a comment as its own only when the signed-in account wrote it and the text holds the marker. The other action searches for a string in the text, optionally by author. Marker plus author is the established way; an id kept in the record is a shortcut, not a replacement, since a comment can be deleted.

## Comparison

| Option                        | Weekly downloads | Stars     | Last release        | Licence   | Fits our code?                                                                                                                               | Cost of leaving later                                                 |
| ----------------------------- | ---------------- | --------- | ------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| OPT-1 `gh` (`gh api`)         | n/a              | not found | not found           | not found | Yes: already required for reads; signs in on both machines; body by file or standard input; needs a typed runner and schemas for its answers | Low: the same three REST calls, so moving to OPT-2 changes one module |
| OPT-2 REST with `fetch`       | n/a              | n/a       | n/a                 | n/a       | Partly: `fetch` is in use and easy to test, but there is no token on a developer's machine and the host and repository must be worked out    | Low: plain REST, no outside code                                      |
| OPT-3 `@octokit/rest`         | 30,492,948       | 669       | v22.0.1, 2025-10-31 | MIT       | No: a new package, which the specification excludes; token problem as OPT-2                                                                  | Medium: its types and errors spread into callers                      |
| OPT-3 `octokit`               | 4,191,414        | 7,887     | v5.0.7, 2026-12-02  | MIT       | No: as above, with more dependencies                                                                                                         | Medium                                                                |
| OPT-4 sticky-comment action   | not found        | 667       | v4.0.2, 2026-12-15  | MIT       | No for the comment (CI cannot read the record); Actions only                                                                                 | Low in code, but every user's workflow would change                   |
| OPT-4 create-or-update action | not found        | 939       | v5.0.0, 2025-10-02  | MIT       | No, as above; fails on fork runs by its own page                                                                                             | Low in code, as above                                                 |
| OPT-4 `actions/github-script` | not found        | 5,074     | v9.0.0, 2026-04-09  | MIT       | No, as above                                                                                                                                 | Low in code, as above                                                 |

`gh`'s own stars, release and licence were not looked up; it is already a requirement here, so they do not bear on the choice.

## Recommendation

I would choose **OPT-1, through `gh api` for both writes**, not `gh pr comment --edit-last`.

- It adds nothing: `gh` is already what the pull-request gates need, and it is signed in on the developer's machine, where OPT-2 and OPT-3 have no token.
- `gh api` with a marker lets lilcaddie find its own comment exactly. `--edit-last` edits whatever the person commented last, which would break AC-9 and AC-10.
- The text goes in a JSON body by `--input`, from standard input or a temporary file, so nothing long is on a command line.
- The same three REST calls underlie OPT-2, so the request shapes and the zod schemas for the answers carry over if `gh` is ever dropped.
- Keep the status `description` short (under 140 characters) and the summary under the 60,000 the specification already sets, since neither limit is written in GitHub's reference.

What would change it: if CI jobs must run where `gh` is not installed, OPT-2 for the status alone (the Actions token is in the environment there) becomes the better half; if the helper that runs programs cannot give a child standard input and a temporary file is unwanted, OPT-2 again; if the owner lifts the no-package rule and more of GitHub's API is wanted later, OPT-3 with `@octokit/rest`.

Not found out:

- The exact words `gh` prints when not signed in or when a token lacks a permission, for these subcommands. Only exit code 4 is documented.
- The comment length limit and its unit, and the status `description` limit, from GitHub's own reference. Both rest on other people's reports.
- Whether the repository's helper for running a program can pass standard input: a question for the code, not the web.
- Whether `gh` is present on every runner image a user might choose, and `gh`'s own stars, licence and latest release.
- How many repositories use each action.
- Nothing was run: no comment was posted and no status set. A trial against a throwaway repository would settle the first two points.

## Sources

Read on 2026-12-18.

- https://cli.github.com/manual/gh_pr_comment — the flags of `gh pr comment`; `--body-file -`; whose comment `--edit-last` edits.
- https://cli.github.com/manual/gh_api — placeholders, `-f` and `-F`, `@file` and `@-`, `--input`, `--paginate`, `--slurp`, when the method becomes `POST`.
- https://cli.github.com/manual/gh_help_environment — `GH_TOKEN`, `GITHUB_TOKEN`, their order, `GH_REPO`, `GH_PROMPT_DISABLED`.
- https://cli.github.com/manual/gh_help_exit-codes — exit codes 0, 1, 2, 4.
- https://cli.github.com/manual/gh_auth_login — the browser flow, the credential store, `GH_TOKEN` in Actions.
- https://docs.github.com/en/rest/issues/comments — the list, create and update endpoints; a pull request is an issue; no length limit stated.
- https://docs.github.com/en/rest/commits/statuses — the status endpoint, its fields, 1,000 per commit and context, push access.
- https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps — which permission each endpoint needs.
- https://docs.github.com/en/actions/security-for-github-actions/security-guides/automatic-token-authentication — setting `permissions:`; `GH_TOKEN` for `gh` in a step.
- https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions — permission names; fork runs made read-only.
- https://docs.github.com/en/actions/concepts/security/github_token — the token is limited to its repository and expires with the job.
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api — primary and secondary rate limits, 403 and 429.
- https://docs.github.com/en/rest/checks/runs — only GitHub Apps create check runs.
- https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/about-status-checks — checks and commit statuses compared.
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches — a required check may be a check or a commit status; expected source.
- https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks — seven days, newest commit, unreported checks block, the warning about checks made with the Actions token.
- https://api.npmjs.org/downloads/point/last-week/@octokit/rest — weekly downloads.
- https://api.npmjs.org/downloads/point/last-week/octokit — weekly downloads.
- https://registry.npmjs.org/@octokit/rest/latest — name, version, licence, repository, dependencies.
- https://registry.npmjs.org/octokit/latest — name, version, licence, repository, dependencies.
- https://github.com/octokit/rest.js and https://api.github.com/repos/octokit/rest.js (and `/releases/latest`) — stars, licence, not archived, release date.
- https://github.com/octokit/octokit.js and https://api.github.com/repos/octokit/octokit.js (and `/releases/latest`) — the same.
- https://github.com/marocchino/sticky-pull-request-comment and https://api.github.com/repos/marocchino/sticky-pull-request-comment (and `/releases/latest`) — inputs, permission, stars, licence, release.
- https://raw.githubusercontent.com/marocchino/sticky-pull-request-comment/main/src/comment.ts — the hidden marker and the author check.
- https://github.com/peter-evans/create-or-update-comment and https://api.github.com/repos/peter-evans/create-or-update-comment (and `/releases/latest`) — inputs, fork note, stars, licence, release.
- https://github.com/peter-evans/create-or-update-comment/blob/main/src/create-or-update-comment.ts — cuts a comment at 65,536 characters.
- https://github.com/actions/github-script and https://api.github.com/repos/actions/github-script (and `/releases/latest`) — what it gives a script, stars, licence, release.
- https://github.com/orgs/community/discussions/27190 — the 65,536 figure, and that it is disputed and undocumented.
- https://opendev.org/zuul/zuul/commit/fb6cc99768104e40bc3c709dfe8a0c8ad09e6123 — a status description over about 140 characters was rejected in one project's tests.
- https://www.npmjs.com/package/@octokit/rest — not found (refused the request); the registry addresses above were used instead.
