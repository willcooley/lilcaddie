---
name: lilcaddie-perf-reduce
description: 'Use when a lilcaddie perf run is in its reduce phase: proving the exact condition a faster algorithm rests on and writing it as a candidate beside the original, which lilcaddie checks against the frozen reference.'
---

# Reduce

Turn the problem into one with a faster known answer, and show that the two are the same problem. The effort goes into the exact condition: a reduction that is almost right passes the examples and fails on the input nobody tried. Then write it, and write a second candidate that differs in kind, because the textbook answer often loses when measured.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `reduce`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/perf/<slug>/problem.md` and `docs/perf/<slug>/perf.json`.
3. Read `docs/perf/<slug>/results.json` if it exists: a candidate was timed before and did not win. Read `docs/perf/<slug>/reduction.md` for what it was.
4. Read the target once more, for where its time goes on the largest inputs.

## 2. Write

`docs/perf/<slug>/reduction.md`, and the candidate at the path `perf.json` names. A scratch file for a second candidate, if you keep one, goes under `docs/perf/<slug>/scratch/`.

Use exactly these headings, in this order:

```markdown
# <Algorithm> — reduction

## Exact condition

The statement the faster algorithm rests on, as a claim that is true or false. E.g. "a window is valid exactly when at most k positions in it have prev[j] >= start".

## Why it holds

The argument, both directions. Which constraint from problem.md each step uses.

## Candidates

- **C-1** The one written as the candidate: its data structures and its cost.
- **C-2** One that differs in kind (another data structure, offline instead of online, a precomputed table, branch-free): its cost, and why C-1 was chosen over it or how the two compared.
```

## 3. Steps

1. Look for structure the constraints give and the target ignores: sorted input, bounded values, monotone boundaries (two pointers), only O(log V) distinct values of a gcd or an OR, answers that do not depend on the input (precompute them once).
2. State the exact condition under "Exact condition". Try to break it by hand with three elements before believing it, most of all where it rests on a greedy order.
3. Write "Why it holds". Where a step needs a constraint, name it. A step you cannot justify is where the counterexample is.
4. Describe at least two candidates under "Candidates" that differ in kind, not in tuning.
5. Write the first at the candidate path, with the same exports and the same behaviour on every legal input as the target: same results, same order, same treatment of its arguments.
6. Write iteratively where recursion could go deeper than about 10^4. Keep numeric state in typed arrays where the language has them, sized from the worst case and not the usual one. Do not allocate inside the hot loop.
7. Run the verify command on the candidate yourself until it passes. When it fails, the printed input is the counterexample: find which step of "Why it holds" it breaks, and fix the argument before the code.
8. If you wrote the second candidate too, time both with the bench command a few times and keep the faster at the candidate path. Say in "Candidates" what you saw.
9. Call `loop_advance`.

## 4. You MUST

- Keep the target exactly as it is. The candidate is a separate file until it has won.
- Keep the candidate’s behaviour identical to the target’s on every legal input, including the order of results and whether arguments are changed.
- After a candidate that did not win, write one that differs in kind. lilcaddie will not time the same text twice.

## 5. You MUST NOT

- You MUST NOT edit `docs/perf/<slug>/perf.json`, or anything under `docs/perf/<slug>/reference/` or `docs/perf/<slug>/proof/`. They are protected: the reference was checked against the original and then frozen, so that no candidate is verified against a reference written to agree with it.
- You MUST NOT fix a failing verification by narrowing what the candidate accepts.
- You MUST NOT use a floating-point shortcut for a comparison without a proven margin or an exact fallback near ties.
- You MUST NOT report a timing of your own as the result. Time things to learn; only lilcaddie’s measurement decides.
- You MUST NOT add a dependency.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The original itself disagrees with the reference on a legal input. That is a bug in the application, not a slow algorithm: tell the user the input and both answers.
- The reference itself is wrong on a legal input. It is protected: tell the user the input and why.
- You can find no candidate with a better cost than the target. Say what dominates its time; the answer may be that it is already as fast as its inputs allow.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/perf/<slug>/reduction.md` exists with the sections "Exact condition", "Why it holds", "Candidates", none of them empty.
- The candidate file exists, and lilcaddie ran the verify command on it: it exited 0 on at least 100 distinct inputs.
- The reference, `perf.json` and the recorded original are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase attacks the candidate with inputs built to be slow or to break it.
