# Clubhouse in the viewer's look — plan audit

This is the second audit. The first found F-1 to F-7 and sent the plan back.

## Spec coverage

| Criterion | Tasks                                    | Covered? |
| --------- | ---------------------------------------- | -------- |
| AC-1      | T-1, T-2, T-3, T-4, T-5, T-6, T-19       | yes      |
| AC-2      | T-1, T-2, T-3, T-4, T-5, T-6, T-19       | yes      |
| AC-3      | T-19                                     | yes      |
| AC-4      | T-20                                     | yes      |
| AC-5      | T-21                                     | yes      |
| AC-6      | T-21                                     | yes      |
| AC-7      | T-22, T-35                               | yes      |
| AC-8      | T-23                                     | yes      |
| AC-9      | T-16, T-17, T-18, T-24, T-39, T-40, T-41 | yes      |
| AC-10     | T-25                                     | yes      |
| AC-11     | T-26                                     | yes      |
| AC-12     | T-27, T-38                               | yes      |
| AC-13     | T-26                                     | yes      |
| AC-14     | T-21, T-22                               | yes      |
| AC-15     | T-13, T-32, T-36, T-37                   | yes      |
| AC-16     | T-14, T-32, T-36, T-37                   | yes      |
| AC-17     | T-2, T-7                                 | yes      |
| AC-18     | T-8                                      | yes      |
| AC-19     | T-9, T-33                                | yes      |
| AC-20     | T-10                                     | yes      |
| AC-21     | T-11                                     | yes      |
| AC-22     | T-12                                     | yes      |
| AC-23     | T-17, T-18, T-34, T-42                   | yes      |
| AC-24     | T-34, T-42                               | yes      |
| AC-25     | T-28                                     | yes      |
| AC-26     | T-29                                     | yes      |
| AC-27     | T-30                                     | yes      |
| AC-28     | T-4, T-15                                | yes      |
| AC-29     | T-31                                     | yes      |

## Architecture conformance

All tasks conform. The five new source files, the script, the generated stylesheet and the licence have a line under "File placement" at the same path, each naming an existing file it copies.

Decision D-2's claim that the container build needs no change was tried in the first audit, for its install step: `pnpm install --frozen-lockfile --filter '@lilcaddie/clubhouse-web...'`, in a folder holding only what the Dockerfile copies, with `@lilcaddie/shared` added to the manifest and the lockfile and its folder absent, exited 0. The image itself was not built.

## Findings

| ID  | Severity                 | Where                              | Problem                                                                                                                                        | Recommendation                                                                     |
| --- | ------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| F-1 | Resolved (was Critical)  | plan.md, U-7                       | The buttons AC-7 names were outlined, so they would not have been accent.                                                                      | A task now makes them filled.                                                      |
| F-2 | Resolved (was Critical)  | plan.md, U-7                       | Nothing marked ids and addresses for AC-12, and `checkout_page.ts` had no unit.                                                                | A task now marks them, and U-7 owns the file.                                      |
| F-3 | Resolved (was Important) | plan.md, U-6 and U-7               | Two scheme controls on the sign-in page.                                                                                                       | One control, in the header, signed in or not.                                      |
| F-4 | Resolved (was Important) | plan.md, U-4                       | The sentence on a run's state would have been written twice.                                                                                   | One component, `clubhouse-run-state`.                                              |
| F-5 | Resolved (was Important) | plan.md, U-1                       | The generated file would have failed the format check.                                                                                         | It is listed in `.prettierignore`.                                                 |
| F-6 | Resolved (was Minor)     | plan.md, U-1                       | The README would have become untrue.                                                                                                           | A task corrects it.                                                                |
| F-7 | Resolved (was Minor)     | spec.md AC-7, AC-10                | Both could claim the dialog's Remove button.                                                                                                   | The plan reads it as AC-10's.                                                      |
| F-8 | Minor                    | plan.md, Approach; architecture.md | The plan says the class names U-5 needs are fixed in the architecture. `data-tone` is; the names for the badge and the scheme control are not. | Use `state` for the badge and `scheme` for the control, which the tests will name. |

## Verdict

pass: every criterion has a task that delivers it, and only a Minor finding is open.
