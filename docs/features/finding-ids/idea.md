# Review findings keep their ids

## Problem

When a code review finds a real problem, the work goes back, is changed, and is reviewed again. Nothing holds the second review to the first. The findings of the first review live only in a document that the second review rewrites: a finding can be renumbered, reworded, or left out, and the review still passes as long as the document has its headings and the verdict says "approve". The record keeps the verdict of each visit and not what was found, so afterwards nobody can tell from the record whether the problem that sent the work back was looked at again. How I know: in two feature runs made in this repository this week (the review method, and notes checked against the code) the review sent the work back; each second review did answer every earlier finding, because the reviewer chose to, and no check would have noticed if it had not.

## Who it is for

The person who approves a run, who wants to know that what the first review found was dealt with and not forgotten. And the reviewer on the second visit, human or agent, who is told exactly which earlier findings to check instead of starting from a blank page.

## Success looks like

- When a review ends with a verdict that sends the work back, each finding it made is on the record under its id, with its severity.
- A later review of the same work cannot pass until it has answered every earlier finding by that id: closed, with what closed it, or still open.
- A later review that leaves an earlier finding out, or gives its id to a different problem, is told which ids are missing and does not pass.
- A later review that says an earlier serious finding is still open cannot give a verdict that lets the work through.
- The reviewer on a later visit is shown the earlier findings it must answer, without having to find them.
- The run's report says, for each finding that sent the work back, how it ended.

## Out of scope

- Judging whether a finding really is closed. The reviewer says so; this holds the reviewer to saying it, for each finding.
- Findings of the security review, the plan audit and the final audit. They have ids of their own and can follow later; this is about the code review, which is the one that sends work back.
- Findings carried from one run to another run.
- Showing findings in the dashboard.
- Changing how many times a review may be attempted, or where the work goes when it is sent back.
