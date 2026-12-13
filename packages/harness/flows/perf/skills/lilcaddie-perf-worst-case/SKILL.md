---
name: lilcaddie-perf-worst-case
description: 'Use when a lilcaddie perf run is in its worst-case phase: building the inputs most likely to break or slow a candidate algorithm, searching for worse ones, and keeping each as a case that is checked from then on.'
---

# Worst case

Random inputs are kind. A candidate that is right and fast on them can still be wrong on a tie, quadratic on a chain, or out of memory on one huge group. Find those inputs now, on purpose, and keep them, so that every later check runs them.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `worst-case`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/perf/<slug>/problem.md` and `docs/perf/<slug>/reduction.md`.
3. Read the candidate, looking for the input that makes each loop run longest and each buffer fill.
4. Read the verify script, for the form of a file under `docs/perf/<slug>/cases/`.

## 2. Write

Files under `docs/perf/<slug>/cases/`, one input each, and `docs/perf/<slug>/worst-cases.md`. A search script, if you keep it, goes under `docs/perf/<slug>/scratch/`.

Use exactly these headings, in this order:

```markdown
# <Algorithm> — worst cases

## Hand-built

- cases/all-equal.json: every element the same. Aimed at the tie handling in C-1.
- cases/max-values.json: every value at the largest the constraints allow. Aimed at overflow.

## Searched

How the search ran: what was mutated, how many generations, what was kept. What it counted besides time (calls, loop iterations).

## Slowest found

The slowest input found for the candidate and for the original, each with its time and the case file that holds it. Whether the candidate's worst is still within the budget in problem.md.
```

## 3. Steps

1. Build by hand: all elements equal; already sorted and reversed; the largest values the constraints allow; the largest size; one huge group and many groups of one; chains and stars for graphs; deep nesting for anything recursive; powers of two for anything with gcd or bits. Keep the ones the constraints allow.
2. Aim at the candidate’s own shortcuts. If it changes keys (hashing, reversing, bucketing), build two inputs that map to the same key. If it prunes, build the input where the pruned branch held the answer. If it sizes a buffer, fill it.
3. Search: start from random legal inputs, mutate one element at a time, keep a mutation when the candidate gets slower, for 20 to 60 generations. Count calls and iterations as well as time: many calls for each result means missing pruning.
4. Save each input worth keeping as a file under `docs/perf/<slug>/cases/` in the form the verify script reads. At least one.
5. Run the verify command on the candidate and on the target. Fix the candidate where it is wrong; then search again, aimed at the fixed candidate.
6. Write `docs/perf/<slug>/worst-cases.md`.
7. Call `loop_advance`.

## 4. You MUST

- Keep every case within the constraints in `problem.md`.
- Keep a case that once made the candidate fail, after the fix.
- Say what the search did not cover.

## 5. You MUST NOT

- You MUST NOT edit `docs/perf/<slug>/perf.json`, or anything under `docs/perf/<slug>/reference/` or `docs/perf/<slug>/proof/`. They are protected: the reference was checked against the original and then frozen, so that no candidate is verified against a reference written to agree with it.
- You MUST NOT remove a case because the candidate fails it.
- You MUST NOT change the target.
- You MUST NOT report a timing of your own as the result. Time things to learn; only lilcaddie’s measurement decides.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The original itself disagrees with the reference on a legal input. That is a bug in the application, not a slow algorithm: tell the user the input and both answers.
- The candidate’s worst case is slower than the original’s and no fix keeps the gain. Call `loop_advance` once more: the run returns to the reduction.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/perf/<slug>/worst-cases.md` exists with the sections "Hand-built", "Searched", "Slowest found", none of them empty.
- `docs/perf/<slug>/cases/` holds at least one file.
- lilcaddie ran the verify command on the target and on the candidate: both exited 0.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase is lilcaddie’s: it times the candidate against the original. The cases are protected from then on.
