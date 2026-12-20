# Clubhouse: signing in with a company account — plan audit

## Spec coverage

| Criterion | Tasks                                 | Covered? |
| --------- | ------------------------------------- | -------- |
| AC-1      | T-19, T-37, T-41, T-48                | yes      |
| AC-2      | T-1, T-2, T-10, T-15, T-41            | yes      |
| AC-3      | T-1, T-2, T-9, T-15, T-19, T-37, T-43 | yes      |
| AC-4      | T-9, T-16, T-42                       | yes      |
| AC-5      | T-17, T-42                            | yes      |
| AC-6      | T-20                                  | yes      |
| AC-7      | T-11                                  | yes      |
| AC-8      | T-18, T-34                            | yes      |
| AC-9      | T-10, T-18, T-34                      | yes      |
| AC-10     | T-3, T-13, T-35                       | yes      |
| AC-11     | T-15                                  | yes      |
| AC-12     | T-8, T-15                             | yes      |
| AC-13     | T-4, T-22, T-23, T-36, T-38, T-44     | yes      |
| AC-14     | T-22, T-44                            | yes      |
| AC-15     | T-4, T-22, T-44                       | yes      |
| AC-16     | T-22, T-44                            | yes      |
| AC-17     | T-5, T-24, T-38, T-45                 | yes      |
| AC-18     | T-5, T-24, T-45                       | yes      |
| AC-19     | T-24, T-45                            | yes      |
| AC-20     | T-6, T-25, T-38, T-46                 | yes      |
| AC-21     | T-25, T-46                            | yes      |
| AC-22     | T-26, T-38, T-45                      | yes      |
| AC-23     | T-27, T-38, T-46                      | yes      |
| AC-24     | T-12                                  | yes      |
| AC-25     | T-12                                  | yes      |
| AC-26     | T-29, T-30, T-49                      | yes      |
| AC-27     | T-30, T-39, T-47                      | yes      |
| AC-28     | T-31                                  | yes      |
| AC-29     | T-32                                  | yes      |
| AC-30     | T-33                                  | yes      |
| AC-31     | T-29, T-30                            | yes      |
| AC-32     | T-12, T-40                            | yes      |
| AC-33     | T-21                                  | yes      |
| AC-34     | T-7, T-13, T-14                       | yes      |
| AC-35     | T-7, T-14, T-16, T-17                 | yes      |
| AC-36     | T-7, T-14, T-28                       | yes      |
| AC-37     | T-7, T-12, T-14                       | yes      |

## Architecture conformance

All tasks conform. Each file a task creates has a line under "File placement" at the same path, naming an existing file it copies: the six new files of `access/`, the two of `project/`, the migration, and the two pages. No task writes something the investigation lists as existing: T-22 and T-24 call `isName`, T-10 calls `setting`, `settingOrNull` and `secretOrNull`, T-31 to T-33 reuse `NO_SUCH_CHECKOUT` and `NO_SUCH_RUN`, and T-15 renews the session as `SessionRoutes.signIn` does. Every step of "Data flow" where data arrives from outside names where it is checked (step 3 for the provider's return, step 4 for the token's texts, step 11 for a project's body) and where the caller is judged (steps 9 and 10); every read of uncontrolled size names its limit (10,000 pending sign-ins, pages of 100, 200 projects, 200 repositories, 500 people, 8 KiB bodies).

## Findings

| ID  | Severity | Where                                                         | Problem                                                                                                                                                 | Recommendation                                                                                                                                                    |
| --- | -------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `plan.md` T-10, T-15; `architecture.md` Data flow step 3, D-7 | The 5-second limit on each call to the identity provider, and reading its configuration at start, are in the architecture and named by no task in words | Build T-10 and T-15 to the data flow; hold the refusal to start with a test, and check the limits in the code review                                              |
| F-2 | Minor    | `plan.md` U-9; `impact.md` Files and modules touched          | `styles.scss` is owned by no unit, and the impact analysis says the projects' pages may need a rule                                                     | Build the two pages from the existing classes (`.short-form`, `.problem`, the tables' boxes). If a new rule is needed, stop: the plan must give the file an owner |
| F-3 | Minor    | `plan.md` T-20                                                | The task keeps a behaviour; if `DELETE /api/session` already works for a `Caller` once T-8 and T-21 are done there is nothing to write                  | Tick it on a passing test of signing out as a member, and say so                                                                                                  |
| F-4 | Minor    | `plan.md` Review of inputs; T-12                              | Existing tests that expect 401 for a reader on an administrator's address will be changed to 403                                                        | Carry it to the final audit as a deviation: the spec's change, made in the tests phase                                                                            |
| F-5 | Minor    | `plan.md` T-36, T-48, T-49                                    | Each names a criterion it serves only loosely: serving the document at the projects' addresses, and the two documents                                   | None needed: each is work the feature cannot ship without                                                                                                         |
| F-6 | Minor    | `spec.md` AC-7; `impact.md` Behaviour that changes            | The 8-hour limit will apply to a key's session too, which the spec's wording allows and only the impact analysis says                                   | Say it in the README (T-35) and carry it to the final audit                                                                                                       |

## Verdict

pass: every criterion has a task, the plan and the architecture describe the same thing, and the six findings are all Minor.
