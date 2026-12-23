---
name: lilcaddie-spike-decide
description: 'Use when a lilcaddie spike run is in its decide phase: showing a person what an investigation found and recommends, for them to decide whether the work is built.'
---

# Decide

Put the findings in front of the person who decides. A spike ends in a decision, not in code: build it, build it differently, drop it, or look further. You report; they decide.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `decide`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/spikes/<slug>/findings.md`.
3. Call `loop_status` for the `verdict`, `risk` and `summary` outputs as they were recorded.

## 2. Write

No file. lilcaddie renders `report.md` in the spike’s folder from its own record.

## 3. Steps

1. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
2. Tell the person, in this order: the verdict and the one fact that decides it; the answer to each question in a line; every issue marked blocker or serious; the risk and the size of the work; and what was not established.
3. Give the next step exactly as `findings.md` has it. If the verdict is to build, give the command that starts the build with that goal, for them to run or to ask you for.
4. Say plainly what the spike did not do: it built nothing, and a prototype that worked once is not a tested feature.
5. End your turn. The person approves with `lilcaddie approve` from their own terminal: that accepts the findings as the record of this investigation. After they have approved, call `loop_advance` once more.
6. If the person disagrees with a finding or asks for more: change no document, and do not call `loop_advance` to go back. While the run waits for their approval it judges nothing and does not move. Tell them the choice is theirs: end this run with `lilcaddie abort` and start a new spike whose goal says what is wrong or missing, or approve it as it stands. Then end your turn.

## 4. You MUST

- Give the verdict exactly as it was recorded, first.
- Name every blocker, even under a verdict to build.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/spikes/<slug>/`: no source, no test, no configuration, no dependency. A spike finds out; it builds nothing. lilcaddie checks this from git at every phase.
- You MUST NOT edit any document under `docs/spikes/<slug>/` in this phase. They are protected, and `report.md` is rendered: an edited report fails its gate.
- You MUST NOT start the build. A new run starts it, after the person has decided.
- You MUST NOT present the recommendation as the decision. The person decides.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the findings. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The report is rendered and unedited.
- The six documents of the spike are unchanged.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. If the work is built, it is a new run that starts from `findings.md`.
