---
name: lilcaddie-perf-spec
description: 'Use when a lilcaddie perf run is in its spec phase: reading an algorithm like a specification, to write down every constraint its inputs obey and the cost a faster version may have.'
---

# Spec

Write down what the algorithm must do and what its inputs are allowed to be, before thinking about speed. Correct on every legal input comes first; fast comes second. Most wins come from structure the inputs are guaranteed to have and the current code does not use, so every guarantee has to be found here.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `spec`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Find the function the goal names with `map_search`, outline its file with `map_file`, and read it whole.
4. Call `map_affected` on its file, and read every caller and every test of it: they show which inputs really occur and which guarantees callers rely on.
5. Call `memory_recall` with the function’s name. An earlier run may have recorded what was tried on it.

## 2. Write

One output, `slug`, and exactly one file: `docs/perf/<slug>/problem.md`.

Use exactly these headings, in this order:

```markdown
# <Algorithm> — problem

## Target

The file and the function. What it returns for an input, in one paragraph, stated without reference to how it is computed now.

## Constraints

- Every bound: sizes, value ranges, total lengths.
- Every guarantee: sorted, unique, non-empty, valid by construction. Say where in the code each one is established.
- What a caller may rely on in the result: order, stability, whether the input may be mutated or returned.

## Budget

The largest input the constraints allow, the cost of the code as it stands on it, and the cost a faster version should have. The deepest recursion the constraints allow.

## Number range

The largest sum or product an input can produce. Whether it stays below 2^53, and what is done where it does not.
```

## 3. Steps

1. Choose a slug: lower case, digits and hyphens. Call `output_set` with key `slug`.
2. Write "Target": the file, the function, and what it returns, as a caller would state it.
3. Write "Constraints". For each bound and guarantee, find the place in the code that establishes it. A guarantee nobody establishes is not one: write it as an open question.
4. Write "Budget". Map the largest input to the work it allows: about 10^8 simple operations a second. Up to 12 elements allow n!, 25 allow 2^n, 500 allow n^3, 10^4 allow n^2, 10^6 allow n log n. Name the regimes where the problem becomes easy, e.g. a limit so large it never binds.
5. Write "Number range". Products or sums above 2^53 need exact arithmetic; a float shortcut needs a proven error margin.
6. Call `loop_advance`.

## 4. You MUST

- State what the function returns without describing how the current code gets there.
- Name, for every guarantee, where it is established.
- Say plainly what you could not establish.

## 5. You MUST NOT

- You MUST NOT change any source file in this phase.
- You MUST NOT assume a bound the code does not enforce. An input a caller can pass is a legal input.
- You MUST NOT propose the faster algorithm here.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal does not name one function or one file. Ask which.
- What the function should return on some legal input is unclear from the code, its callers and its tests.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set.
- `docs/perf/<slug>/problem.md` exists with the sections "Target", "Constraints", "Budget", "Number range", none of them empty.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase writes a slow, obviously correct reference from "Target" and an input generator from "Constraints".
