# Clubhouse page redesign — plan audit

## Spec coverage

| Criterion | Tasks                      | Covered? |
| --------- | -------------------------- | -------- |
| AC-1      | T-45, T-51, T-56           | yes      |
| AC-2      | T-46                       | yes      |
| AC-3      | T-47, T-55                 | yes      |
| AC-4      | T-48                       | yes      |
| AC-5      | T-49                       | yes      |
| AC-6      | T-50, T-51                 | yes      |
| AC-7      | T-53                       | yes      |
| AC-8      | T-53                       | yes      |
| AC-9      | T-6, T-7, T-8, T-13, T-18  | yes      |
| AC-10     | T-1, T-9, T-12             | yes      |
| AC-11     | T-1, T-7, T-12             | yes      |
| AC-12     | T-10, T-12                 | yes      |
| AC-13     | T-2                        | yes      |
| AC-14     | T-2                        | yes      |
| AC-15     | T-11                       | yes      |
| AC-16     | T-11                       | yes      |
| AC-17     | T-3, T-15, T-16, T-18      | yes      |
| AC-18     | T-14, T-15                 | yes      |
| AC-19     | T-17                       | yes      |
| AC-20     | T-3                        | yes      |
| AC-21     | T-19, T-24, T-52           | yes      |
| AC-22     | T-25                       | yes      |
| AC-23     | T-26                       | yes      |
| AC-24     | T-27                       | yes      |
| AC-25     | T-19, T-29, T-52           | yes      |
| AC-26     | T-30                       | yes      |
| AC-27     | T-31                       | yes      |
| AC-28     | T-32                       | yes      |
| AC-29     | T-34, T-54, T-56           | yes      |
| AC-30     | T-35                       | yes      |
| AC-31     | T-36                       | yes      |
| AC-32     | T-20, T-39, T-54, T-56     | yes      |
| AC-33     | T-20, T-40                 | yes      |
| AC-34     | T-22, T-43                 | yes      |
| AC-35     | T-28, T-33, T-37, T-41     | yes      |
| AC-36     | T-28, T-37, T-38           | yes      |
| AC-37     | T-23, T-28, T-37, T-42     | yes      |
| AC-38     | T-4, T-5, T-38, T-44, T-55 | yes      |
| AC-39     | T-21                       | yes      |

## Architecture conformance

All tasks conform to the components and decisions D-1 to D-6. This is the second audit: the first found that no task put `PageHelp` on the Runs page, although `architecture.md` ("File placement") says the Runs page uses it. The plan now has T-42 for it, and the tasks after it are renumbered.

Other checks:

- Placement: every new file (`run_outcome.ts`, `page_help.ts`, `repositories_page.ts`, `runs_page.ts`) has a line under "File placement" at the same path, naming an existing file it copies.
- Repetition: no task rewrites what `investigation.md` lists as existing. T-40 reuses `ShowMore` and `loadMore`, T-31 reuses `RemoveDialog`, T-14 shares `IN_A_PROJECT_OF_THEIRS`, T-16 and T-17 reuse `pageOf`, `placeIn` and `NO_SUCH_PAGE`, and T-21 reuses `ask`. `outcomeOf` (T-22) does not repeat `TrustMark`, which keeps its own sentence of what a mark proves.
- Edges of the design: every step of "Data flow" where data arrives from outside names where it is checked:
  - the caller is judged in `AccessRules`, then by `seenBy` in the store;
  - `after` is checked by `placeIn` before the store is read;
  - the project id is passed as a parameter;
  - answers are parsed with zod in the page.

  Every read of uncontrolled size has a limit: 200 projects, 200 repositories, 500 people, five runs a project, and 101 runs a page.

- Risks in `impact.md`: each is met by a task (T-2, T-4, T-5, T-8, T-9, T-10, T-14, T-15) or named for the tests, review or verification phase, as its row says.

## Findings

| ID  | Severity | Where | Problem | Recommendation |
| --- | -------- | ----- | ------- | -------------- |

No findings.

## Verdict

pass: every criterion has a task, and the plan and the architecture now agree.
