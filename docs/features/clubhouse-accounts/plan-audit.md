# Clubhouse accounts — plan audit

The second audit, after the plan was revised for F-1 of the first.

## Spec coverage

| Criterion | Tasks                                          | Covered? |
| --------- | ---------------------------------------------- | -------- |
| AC-1      | T-1, T-15, T-26, T-37                          | yes      |
| AC-2      | T-15, T-38                                     | yes      |
| AC-3      | T-26, T-37                                     | yes      |
| AC-4      | T-26, T-37                                     | yes      |
| AC-5      | T-1, T-15                                      | yes      |
| AC-6      | T-15                                           | yes      |
| AC-7      | T-16, T-26, T-29, T-37, T-46                   | yes      |
| AC-8      | T-18, T-27, T-29, T-36, T-42, T-46             | yes      |
| AC-9      | T-7, T-19, T-27, T-42                          | yes      |
| AC-10     | T-7, T-41                                      | yes      |
| AC-11     | T-8, T-9                                       | yes      |
| AC-12     | T-10                                           | yes      |
| AC-13     | T-27, T-34, T-41                               | yes      |
| AC-14     | T-17, T-18, T-27, T-42                         | yes      |
| AC-15     | T-17, T-26, T-38                               | yes      |
| AC-16     | T-17                                           | yes      |
| AC-17     | T-19, T-25                                     | yes      |
| AC-18     | T-30, T-44, T-49, T-51                         | yes      |
| AC-19     | T-44, T-49                                     | yes      |
| AC-20     | T-23, T-33, T-48                               | yes      |
| AC-21     | T-23, T-44                                     | yes      |
| AC-22     | T-12, T-13                                     | yes      |
| AC-23     | T-14, T-30, T-50                               | yes      |
| AC-24     | T-14, T-50                                     | yes      |
| AC-25     | T-23, T-45, T-50, T-51                         | yes      |
| AC-26     | T-25                                           | yes      |
| AC-27     | T-25                                           | yes      |
| AC-28     | T-23, T-30, T-51                               | yes      |
| AC-29     | T-23                                           | yes      |
| AC-30     | T-44                                           | yes      |
| AC-31     | T-19, T-27, T-29, T-33, T-36, T-43, T-46, T-48 | yes      |
| AC-32     | T-27, T-43                                     | yes      |
| AC-33     | T-19, T-25                                     | yes      |
| AC-34     | T-22, T-27                                     | yes      |
| AC-35     | T-20, T-25, T-40                               | yes      |
| AC-36     | T-20                                           | yes      |
| AC-37     | T-20, T-40                                     | yes      |
| AC-38     | T-22, T-26                                     | yes      |
| AC-39     | T-39                                           | yes      |
| AC-40     | T-28                                           | yes      |
| AC-41     | T-28                                           | yes      |
| AC-42     | T-35, T-47, T-49                               | yes      |
| AC-43     | T-4, T-24, T-30                                | yes      |
| AC-44     | T-4, T-24, T-30                                | yes      |
| AC-45     | T-5, T-24, T-34, T-44                          | yes      |
| AC-46     | T-6, T-24                                      | yes      |
| AC-47     | T-24                                           | yes      |
| AC-48     | T-1, T-11, T-31, T-32                          | yes      |
| AC-49     | T-1, T-17                                      | yes      |
| AC-50     | T-21, T-30                                     | yes      |
| AC-51     | T-24, T-30                                     | yes      |
| AC-52     | T-2, T-3, T-21, T-30                           | yes      |
| AC-53     | T-27, T-38                                     | yes      |

## Architecture conformance

All tasks conform. Every new file in the plan has a line under "File placement" at the same path, naming an existing file it copies. No task writes again what "Relevant code" of `investigation.md` lists as there to call.

## Findings

| ID  | Severity | Where                                           | Problem                                                                                                                                                                                                        | Recommendation                                                                                                     |
| --- | -------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| F-2 | Minor    | `architecture.md` D-7, `spec.md` AC-51          | An attempt held off by a limit gets no row of its own. AC-51 speaks of a sign-in that is refused, so this holds only if the row written where the limit begins says why and for how long attempts are held off | Have that row name the limit and its 15 minutes, test it, and tell the owner of the choice at the approval to ship |
| F-3 | Minor    | `plan.md` T-25                                  | It names AC-26 and AC-27, which `SessionRoutes.signOut` and `SignInAge` already give every session                                                                                                             | Leave the task; test both criteria for a session of an account, since the new filter sits beside them              |
| F-4 | Minor    | `architecture.md` data flow 3 and 5, AC-22      | Measuring 50 attempts for each reason passes the limits of AC-43 and AC-44 unless the test moves its clock or varies addresses                                                                                 | Move the test's clock between attempts; never raise a limit for a test                                             |
| F-5 | Minor    | `architecture.md` data flow 17, `spec.md` AC-47 | A person who is signed in can be kept from changing their password by somebody else's ten wrong tries at their address                                                                                         | Accept it: they stay signed in, and it ends after 15 minutes. Say so in the README beside the limits               |

F-1 of the first audit (`apps/clubhouse-web/README.md`, `docs/ARCHITECTURE.md` and `docs/GUIDE.md` belonged to no unit) is resolved by U-14, T-49 to T-51. The recommendations of F-2 and F-5 are taken into D-7 and T-30.

## Verdict

pass: every criterion has a task, the three documents the first audit found without an owner belong to U-14, and only minor findings are open.
