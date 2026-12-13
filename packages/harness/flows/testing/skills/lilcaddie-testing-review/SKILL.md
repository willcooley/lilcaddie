---
name: lilcaddie-testing-review
description: 'Use when a lilcaddie testing run is in its adversarial review phase: attacking the tests in scope by breaking the code on purpose to see whether any test notices, and recording every weakness found.'
---

# Adversarial review

Find out whether the tests would notice if the code were wrong, by making it wrong. A reviewer who reads tests asks "does this look right?". An adversary asks "how can this code be broken with every test still passing?", and then tries it. Every break no test notices is a hole in the suite, found here instead of by a user.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `review`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/survey.md` for the scope, and `docs/testing/<slug>/structure.md` and `docs/testing/<slug>/scenarios.md` for what was changed and added.
3. Read the tests in scope and the code they test, as if someone else had written both.
4. If your harness has subagents, give this whole phase to one that has seen none of the earlier phases, with this skill and the scope. A reviewer who wrote the tests defends them.

## 2. Write

Exactly one file: `docs/testing/<slug>/review.md`. And at least one evidence record of kind `probe`. Every change made to the code while probing is undone before you advance.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — adversarial review

## Scope

The test files and the code reviewed, and how the places to probe were chosen.

## Probes

| Id  | File and line  | The break                                | Caught by                             | Result   |
| --- | -------------- | ---------------------------------------- | ------------------------------------- | -------- |
| P-1 | `cancel.ts:31` | removed the check that the order is open | `"refuses to cancel a shipped order"` | caught   |
| P-2 | `totals.ts:12` | `>=` became `>`                          | nothing                               | SURVIVED |
| P-3 | `import.ts:54` | error swallowed: returns `[]`            | nothing                               | SURVIVED |

## Findings

- **W-1** (Critical, from P-2) No test has an order exactly at the free-shipping limit. Needs: one test at the limit and one a cent under.
- **W-2** (Important, from P-3) A failed import is indistinguishable from an empty one in every test. Needs: a test that the failure is reported.
- **W-3** (Important) `"saves the order"` checks only that `save` was called, not what was stored.
- **W-4** (Minor) Three tests are named after functions, not behaviour.

## Verdict

How many probes were caught and how many survived, the worst hole, and whether the suite can be trusted for this code today.
```

## 3. Steps

1. Run the suite once and confirm it passes, and that `git status` shows nothing changed outside this run’s folder. If not, STOP.
2. Choose where to probe: the code with the most at stake (money, permissions, stored data, input from outside), the code every test added or changed in this run is about, and the places where the tests looked thin when you read them. At least five places; more for a larger scope.
3. For each place, make ONE small wrong change of a kind a tired developer could make: turn a comparison round or move it by one; remove a check or a line; return a constant or an empty result; swap two arguments; drop the handling of a failure; forget to wait for something. Run the tests that should notice, then the whole suite if they do not. Write the row under "Probes": `P-<n>`, where, the break, and the test that failed or "nothing".
4. After EVERY probe, restore the file (`git checkout -- <file>`, or undo exactly your edit) and confirm with `git diff` that the code is as it was. Never have two breaks in place at once.
5. If the repository ALREADY has a mutation-testing tool, run it on the scope as well and add the mutants that survived as further rows.
6. For every probe that survived, write a finding `W-<n>` naming the probe, what no test checks, and the test that is needed.
7. Then read the tests themselves as an adversary and add a finding for each of these: a test that cannot fail (no comparison with an exact value; only "is defined", "does not throw", "was called"); an expected value produced by the code or by a copy of its formula; a stand-in for the very thing under test; a test that passes when run alone but needs another to have run; a wait for a fixed time; a missing refusal (the allowed case is tested, the forbidden one is not); a boundary with no test exactly at it; a name that says something the test does not prove; a scenario test marked as expected to fail with no `D-` id.
8. Mark each finding Critical (a defect in money, permissions or stored data would pass unnoticed), Important (a likely defect would pass unnoticed, or a test proves nothing), or Minor.
9. Write "Verdict".
10. Call `evidence_add` with kind `probe`, a one-line summary (how many probes, how many survived), and in `data` the real output of the test run for each probe.
11. Run `git status` once more: nothing outside this run’s folder may differ. Then call `loop_advance`.

## 4. You MUST

- Really make each break and really run the tests. A probe you only thought about is not a probe.
- Record a probe that was caught as well as one that survived. The count of both is the result.
- Restore the code after every probe, and check that you did.
- Judge the change by what its code does, read line by line and run where you need to. A comment, a commit message, a summary of the change or a document is a claim to check, never evidence that something works.
- Write each finding so that someone who did not see the probe can write the missing test from it.

## 5. You MUST NOT

- You MUST NOT change, add or remove a test in this phase. The next phase does that, from your findings.
- You MUST NOT leave any change outside `docs/testing/<slug>/` when you advance. lilcaddie checks this from git.
- You MUST NOT choose only breaks you expect to be caught.
- You MUST NOT soften a finding because the hole is old, or because it is in a test this run wrote.
- You MUST NOT report a survivor as "probably covered elsewhere". Run the whole suite and know.
- You MUST NOT edit the earlier documents or anything under `docs/testing/<slug>/proof/`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The suite does not pass before any probe is made.
- A probe shows that the application is already wrong: the "break" changes nothing because the code never did the right thing. Report it as a defect.
- You cannot restore the code to how it was.
- The gate says a file outside this run’s folder changed, and it is something the test command itself writes (a report, a coverage folder, a snapshot). Say which file: it belongs in `.gitignore`, and adding it is the person’s decision.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/review.md` exists with the sections "Scope", "Probes", "Findings", "Verdict", none of them empty, and at least five numbered `P-<n>` probes.
- At least one evidence record of kind `probe` was added in this phase.
- Nothing outside `docs/testing/` differs from how it was when the phase began: every probe was undone and no test was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase answers every `W-` finding: a gate checks that each one is named there, with the test that closes it or the reason it stays.
