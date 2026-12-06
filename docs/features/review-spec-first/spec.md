# A code review asks first whether the change does what was asked — specification

## Summary

The code review of the feature, bug, migration and debt flows is done in two stages, in order. First, spec compliance: for each criterion of the run, the reviewer says whether the change meets it. Then, and only if every criterion is met, code quality. The review phase is refused while a criterion is left out, has no answer or is not met, and while code quality was skipped although every criterion was met. Each refusal names the criteria.

In this document, "the criteria" are the ids the run is held to: the `AC-` ids of `spec.md` in a feature run, the `AC-` ids of `bug.md` in a bug run, and the `B-` ids of `scope.md` in a migration or debt run. "The source document" is the file that holds them. "The review" is the run's `review.md`.

## Acceptance criteria

What the reviewer is told:

- **AC-1** WHEN an agent reads the instructions for the code review phase of a feature, bug, migration or debt run THE SYSTEM SHALL tell it to judge spec compliance for every criterion first, and code quality second.
  Verified by test: the generated review skill of each of the four flows names the "Spec compliance" stage before the "Code quality" stage.
- **AC-2** WHEN an agent reads those instructions THE SYSTEM SHALL tell it to write "Not reviewed" under "Code quality" when any criterion is not met, and to send the work back.
  Verified by test: the generated review skill of each of the four flows holds the phrase "Not reviewed" and says the verdict is `changes`.
- **AC-3** WHEN an agent reads those instructions THE SYSTEM SHALL show it the form of a spec compliance line: the criterion's id, then `met` or `not met`, then where in the code.
  Verified by test: the template in each generated review skill holds a `met` line and a `not met` line under "Spec compliance".

What the phase is refused for:

- **AC-4** IF the review has no "Spec compliance" section or no "Code quality" section THEN THE SYSTEM SHALL refuse the phase, naming the missing section.
  Verified by test: a review without "Code quality" is refused with a reason naming "Code quality".
- **AC-5** IF a criterion of the source document is named on no line of the review's "Spec compliance" section THEN THE SYSTEM SHALL refuse the phase, naming the criterion.
  Verified by test: a spec with AC-1 and AC-2 and a review naming only AC-1 is refused with a reason naming AC-2.
- **AC-6** IF a criterion is named in "Spec compliance" but none of its lines says `met` or `not met` THEN THE SYSTEM SHALL refuse the phase, naming the criterion as one with no answer.
  Verified by test: a review line `- AC-1 — src/a.ts:3` is refused with a reason naming AC-1 and the two answers.
- **AC-7** IF a line of "Spec compliance" says a criterion is `not met` THEN THE SYSTEM SHALL refuse the phase, naming the criterion as not met.
  Verified by test: a review line `- AC-2 not met — the empty case returns nothing` is refused with a reason naming AC-2.
- **AC-8** IF "Spec compliance" names an id of the criteria's kind that the source document does not hold THEN THE SYSTEM SHALL refuse the phase, naming the id as no criterion of this run.
  Verified by test: a review naming AC-9 against a spec of AC-1 and AC-2 is refused with a reason naming AC-9.
- **AC-9** IF every criterion is met and "Code quality" begins with the words "Not reviewed" THEN THE SYSTEM SHALL refuse the phase, saying that code quality must be reviewed once every criterion is met.
  Verified by test: a review with every criterion met and "Not reviewed" under "Code quality" is refused with that reason.
- **AC-10** WHEN more than one criterion is refused THE SYSTEM SHALL name every refused criterion in the one refusal.
  Verified by test: a review missing AC-1 and marking AC-3 not met is refused once, naming both.
- **AC-11** IF the source document or the review does not exist THEN THE SYSTEM SHALL refuse the phase, naming the file.
  Verified by test: judging with no `spec.md` is refused with a reason naming `spec.md`.
- **AC-12** IF the source document holds more than 200 criteria THEN THE SYSTEM SHALL refuse the phase, naming the limit of 200.
  Verified by test: a spec of 201 criteria is refused with a reason naming 200.

What passes:

- **AC-13** WHEN every criterion has a line saying `met` and "Code quality" does not begin with the words "Not reviewed" THE SYSTEM SHALL pass the spec compliance check.
  Verified by test: a review with AC-1 and AC-2 met and one sentence under "Code quality" passes.
- **AC-14** WHEN the answer `met` or `not met` is read THE SYSTEM SHALL read it whatever its case, as whole words, on a list line or a table row.
  Verified by test: a table row `| AC-1 | Met | src/a.ts:3 |` counts as met, and `| AC-2 | Not met | … |` as not met.
- **AC-15** WHEN a criterion has more than one line and any of them says `not met` THE SYSTEM SHALL count it as not met.
  Verified by test: AC-1 with a `met` line and a `not met` line is refused as not met.
- **AC-16** WHEN the source document holds no criteria THE SYSTEM SHALL pass the spec compliance check, saying there were none.
  Verified by test: a scope with no `B-` ids passes with a message saying it has no criteria.

What does not change:

- **AC-17** WHEN the gates of any other phase, of the security flow's review, or of any other flow are judged THE SYSTEM SHALL judge them as it does today.
  Verified by test: the new check is named by the review phase of the feature, bug, migration and debt loops and by no other phase of any flow.
- **AC-18** WHEN a run in those four flows is driven from start to end with reviews in the new form THE SYSTEM SHALL pass every phase as it does today.
  Verified by test: the end-to-end drives of the feature, bug and migration flows in `flows.test.ts` pass with their reviews written in the new form; the tech-debt flow, whose review is built by the same code as the migration flow's, is held by the trace test of AC-17.

## Non-goals

- Who writes the reviewer's instructions, and whether the reviewer is a fresh session.
- The security flow's review, held to its `SEC-` findings rather than to criteria.
- Changing what the code quality stage looks for, or adding to it.
- Giving criteria a priority.
- Checking that the place a `met` line names really delivers the criterion: that is the reviewer's reading, and the audit phase checks each criterion again with evidence.
- Splitting the review into two phases.

## Assumptions

- The two stages are two sections of the one `review.md`, in the one review phase, not two phases. Two phases would add a phase to four flows, change every count and route that names the review phase, and still be done by the same session. Recorded as a decision for a person to overturn.
- A criterion that is not met is also a Critical finding with an `R-` id in "Findings", as it is today, so that the phases the work returns to answer it by id. The new check does not judge "Findings".
- A line of "Spec compliance" answers for the first criterion id on it, and its answer is the first `met` or `not met` after that id. Another id later on the same line, as in "AC-1 met, as AC-2 already required", is not answered by that line.
- A "Code quality" section that begins with the words "Not reviewed", in any case, counts as skipping the stage, so that the reviewer can say why after them. Anything else is taken as a review.
- The spec compliance check reads the same source document and id kind that the flow's other trace gates already read.
- 200 criteria is the limit the specification gate already uses.
- Anyone who can start a run can have its review judged; the check reads files of the repository and changes nothing. So there is no caller who is refused.
- No screen changes: the refusals appear in a terminal or an agent's session. So `has_ui` is false.

## Clarifications

- Behaviour in scope: assumed
- Terms and data: clear
- What a person sees: clear
- Limits of speed, size and load: assumed
- Failure cases: clear
- Who may do it: clear
- Other systems it meets: assumed
- How done is recognised: clear

Nothing needed asking.

Each assumed point is under "Assumptions". Behaviour in scope: one phase with two sections, not two phases. Limits: the 200 of the specification gate. Other systems: the work on the reviewer's instructions, claimed by another session, changes the same review skill; it is left to that work, and the two meet when the second lands.

## Open questions

None.
