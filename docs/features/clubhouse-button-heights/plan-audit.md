# Clubhouse buttons at their old height, and a hint shown whole — plan audit

## Spec coverage

| Criterion | Tasks | Covered? |
| --------- | ----- | -------- |
| AC-1      | T-1   | yes      |
| AC-2      | T-1   | yes      |
| AC-3      | T-1   | yes      |
| AC-4      | T-1   | yes      |
| AC-5      | T-1   | yes      |
| AC-6      | T-3   | yes      |
| AC-7      | T-2   | yes      |
| AC-8      | T-3   | yes      |
| AC-9      | T-3   | yes      |

## Architecture conformance

All tasks conform. T-1 is D-1's line height, in the rule D-2 names, under the variable D-3 names. T-3 is D-1's `subscriptSizing="dynamic"` on the one field. T-2 is D-4. No task creates a file, and "File placement" says so. No task writes something `investigation.md` lists as existing: the token and the input are used, not written again. "Data flow" says that no data arrives from outside and nothing of uncontrolled size is read, which matches the two components.

Every risk in `impact.md` has a way it is caught: a criterion measured in Chrome, a test, or the measuring during the build that T-2 needs.

## Findings

| ID  | Severity | Where                                             | Problem                                                                                                                                                                                                        | Recommendation                                                                                                                             |
| --- | -------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| F-1 | Minor    | `plan.md` T-2                                     | The task is conditional: it changes `.short-form` only "if the field's new sizing changes" the distance. If the distance is unchanged there is nothing to write, and the task is ticked on a measurement alone | Tick it with the two measurements written down in the build's summary or in `plan.md`'s review of inputs, whether or not a rule was needed |
| F-2 | Minor    | `plan.md` T-1; `impact.md` Behaviour that changes | The rule also covers "Try again" and "Show more", outlined buttons the spec's assumption does not list among "the buttons checked"                                                                             | Measure them at verification under AC-3, which says "every other button"                                                                   |
| F-3 | Minor    | `spec.md` AC-8                                    | It was reworded during the investigation, after the spec phase, keeping its id                                                                                                                                 | Carry it to the final audit as a deviation; the reason is in the spec's assumptions                                                        |

## Verdict

pass: every criterion has a task, the tasks follow the architecture's four decisions, and the three findings are Minor.
