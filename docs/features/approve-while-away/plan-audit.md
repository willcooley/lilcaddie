# Approve while away — plan audit

## Spec coverage

| Criterion | Tasks                 | Covered? |
| --------- | --------------------- | -------- |
| AC-1      | T-6, T-10, T-14, T-19 | yes      |
| AC-2      | T-6, T-14, T-19       | yes      |
| AC-3      | T-6, T-14, T-19       | yes      |
| AC-4      | T-6                   | yes      |
| AC-5      | T-5, T-18             | yes      |
| AC-6      | T-5, T-18             | yes      |
| AC-7      | T-2, T-13, T-16       | yes      |
| AC-8      | T-2, T-13             | yes      |
| AC-9      | T-4, T-12, T-13, T-20 | yes      |
| AC-10     | T-5                   | yes      |
| AC-11     | T-4                   | yes      |
| AC-12     | T-7, T-19             | yes      |
| AC-13     | T-7, T-20             | yes      |
| AC-14     | T-7                   | yes      |
| AC-15     | T-8                   | yes      |
| AC-16     | T-8                   | yes      |
| AC-17     | T-8                   | yes      |
| AC-18     | T-8                   | yes      |
| AC-19     | T-15, T-17            | yes      |
| AC-20     | T-3                   | yes      |
| AC-21     | T-1                   | yes      |
| AC-22     | T-5, T-17, T-18, T-21 | yes      |
| AC-23     | T-6                   | yes      |
| AC-24     | T-9                   | yes      |
| AC-25     | T-11, T-21            | yes      |

## Architecture conformance

All tasks conform. Every new file in the plan has a line under "File placement"
at the same path, naming an existing file it copies. No task writes again what
`investigation.md` lists as there: the passkey check, the signed text, the
ledger's place and what a run rested on are all called.

## Findings

| ID  | Severity | Where                                 | Problem                                                                                             | Recommendation                                                    |
| --- | -------- | ------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| F-1 | Minor    | spec.md AC-16, architecture.md step 5 | A link made while the run is still going is voided by the next judging of its gates                 | Say so when the link is made, as the impact analysis already asks |
| F-2 | Minor    | architecture.md D-1                   | The page is served only from `main`, so nothing here works on a phone until a release puts it there | Say so in the guide and to the owner                              |
| F-3 | Minor    | architecture.md step 10               | Trust is kept in a file an agent can write, which `docs/THREAT_MODEL.md` already lists as open      | Name it beside the new route's limits in T-20                     |

## Verdict

pass: every criterion has a task, and no finding is Critical or Important.
