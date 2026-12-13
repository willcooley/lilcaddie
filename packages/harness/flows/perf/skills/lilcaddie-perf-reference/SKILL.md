---
name: lilcaddie-perf-reference
description: 'Use when a lilcaddie perf run is in its reference phase: writing a brute force over the original definition, a generator of legal inputs and a timed workload, and having lilcaddie check the algorithm as it stands against them.'
---

# Reference

Build the check before the thing it checks. A brute force that follows the definition word for word is slow and obviously right; a generator that respects every constraint feeds it. lilcaddie runs them against the algorithm as it stands, and from the next phase on they are frozen. A reference written after the candidate tends to agree with it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `reference`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/perf/<slug>/problem.md`.
3. Read the target file again, and how its tests load it: the scripts must load an implementation from a path they are given.

## 2. Write

Under `docs/perf/<slug>/`: `reference/` with the verify script and the bench script (in the application’s own language, run by a command that already works in this repository), and `perf.json` in this form:

```json
{
  "target": "src/match/glob.ts",
  "candidate": "src/match/glob.candidate.ts",
  "verify": "node docs/perf/<slug>/reference/verify.mjs {impl}",
  "bench": "node docs/perf/<slug>/reference/bench.mjs {impl}"
}
```

## 3. Steps

1. Write the brute force from "Target" in `problem.md`: try everything the definition allows (all subsets, all orders, every position) and keep the answer. It shares no code and no idea with the target.
2. Write the generator from "Constraints". It produces only legal inputs, from a seeded generator such as mulberry32, never `Math.random`. Draw from small pools (two to four distinct values, sizes up to ten) so that ties and equal elements occur; random large values test almost nothing.
3. Where the input space is small enough, enumerate it whole instead of sampling: every input up to a size.
4. Write the verify script. It takes the path of an implementation, loads it, and compares it with the brute force on every generated input and on every file under `docs/perf/<slug>/cases/` (there are none yet; a later phase adds them, and this script is frozen by then). On a disagreement it prints the input and both answers and exits 1. On agreement it prints `CASES: <n>` as its last line, where n counts distinct inputs, and exits 0. It needs at least 100.
5. Give every loop that waits for distinct inputs a cap on attempts, so that a weak generator fails loudly instead of hanging. Pass a copy to an implementation that may change its input.
6. Write the bench script. It takes the path of an implementation, builds a fixed workload from a fixed seed (many small inputs and some at the largest size the constraints allow, as the application really sees them) and calls the implementation on each. lilcaddie times the whole process from start to exit, so the calls must dominate: the original should take about a second, and no less than 200 ms.
7. Write `docs/perf/<slug>/perf.json`. `candidate` is a file that does not exist yet, beside the target, so that its imports resolve the same way.
8. Run the verify command on the target yourself, with its path in place of `{impl}`. Then break the target on purpose in a scratch copy and confirm the script catches it: a check that cannot fail checks nothing.
9. Call `loop_advance`. lilcaddie runs the verify command and one timed run on the target, and records the original.

## 4. You MUST

- Write the brute force from the definition, not from the target’s code.
- Encode every constraint in the generator. An input outside the constraints that makes an implementation fail is a generator bug.
- Count distinct inputs in the `CASES` line.
- Make the workload the same on every run: fixed seed, no clock, no network.

## 5. You MUST NOT

- You MUST NOT change the target, or any other application file.
- You MUST NOT test the target against a second copy of its own algorithm.
- You MUST NOT write the candidate yet.
- You MUST NOT add a dependency to write these scripts. Use what the repository already runs.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The original itself disagrees with the reference on a legal input. That is a bug in the application, not a slow algorithm: tell the user the input and both answers.
- No brute force is feasible even on small inputs. Say why; a slower exact method on medium inputs may serve, and the user should agree to it.
- The repository has no command that can run a script in the application’s language.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/perf/<slug>/perf.json` is JSON with `target` (a file that exists), `candidate` (another path in the repository), and `verify` and `bench`, each a command naming `{impl}`. It has no other keys.
- lilcaddie ran the verify command on the target: it exited 0 and its last `CASES:` line counts at least 100.
- lilcaddie ran the bench command on the target once: it exited 0 and took at least 200 ms.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie writes `docs/perf/<slug>/proof/baseline.json` and a copy of the original beside it. From the next phase on `perf.json`, `reference/` and `proof/` are protected.
