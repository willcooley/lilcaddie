---
name: lilcaddie-tune-propose
description: 'Use when a lilcaddie tune run is in its propose phase: proposing one change to a loop’s instructions or a skill, and having lilcaddie measure it against the text as it stands.'
---

# Propose

Find the one thing the text does not say that cost the agent a failed check, say it, and let the measurement decide. You are not the agent being measured: you read what went wrong for it and change what it is told. One change at a time, because two changes measured together cannot be told apart, and a rewrite drifts toward short, general wording that loses what earlier runs taught.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `propose`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/tune/<slug>/proof/baseline.json`: the score on each case with the text as it stands.
3. Read the files under `docs/tune/<slug>/runs/baseline/`: for each replay of a case that is not held out, which checks failed and what each last said.
4. Read the text the agent was shown in the phase that failed: the phase’s `instructions` in `.lilcaddie/loops/<loop>.json`, and the skill it names under `.lilcaddie/skills/`.
5. Run `lilcaddie tune report`: the lessons drafted from checks that failed and then passed are candidates for a line of text.
6. Read `docs/tune/<slug>/results.json` if it exists: the candidate measured before this one, and how it scored.

## 2. Write

Exactly one file under `docs/tune/<slug>/candidate/`: a copy of the file it rewords, at the same path it has under `.lilcaddie/`. For example `docs/tune/<slug>/candidate/loops/change.json` for `.lilcaddie/loops/change.json`.

## 3. Steps

1. Find the check that failed most across the cases you can read, and what it said. Find where the text the agent was shown should have told it, and did not: not said, said vaguely, buried, or contradicted elsewhere.
2. Copy that one file from `.lilcaddie/<path>` to `docs/tune/<slug>/candidate/<path>`. Remove any other file from `docs/tune/<slug>/candidate/`.
3. Make one change in the copy, of at most 40 lines: state the rule the failing check enforces, where the agent will read it before it does the work. In a loop file change only the `instructions` of a phase.
4. Call `loop_advance`. lilcaddie has the agent do every case again with the candidate. An agent does every case again, several times, so it can take an hour or more. Wait for it. Do NOT call it a second time while you wait.
5. If it answers that the run moved to the `ship` phase, the candidate won: call `loop_status` and use that phase’s skill.
6. Otherwise it says why the candidate did not win and lists the cases that are not held out, worst first, with what a failing check last said. Read them. Decide whether the rule was wrong, in the wrong place, or too narrow.
7. Copy the file again from `.lilcaddie/<path>`, so that the candidate starts from the text as it stands, and make one different change. Then go on from step 4.

## 4. You MUST

- Write every rule so that it holds for any work of that kind, in words that do not mention a case.
- Keep the file’s format: front matter, headings, placeholders, and in a loop file everything but the `instructions` you reword.
- Change the candidate between two measurements. lilcaddie refuses to measure the same candidate twice, and runs nothing.

## 5. You MUST NOT

- You MUST NOT edit any file under `.lilcaddie/`. The candidate is the only place your change lives; a person puts it in place after it has won and been approved.
- You MUST NOT change a gate, a command, an output, a policy or the order of phases, in the candidate or anywhere. They decide what passes; a candidate that touches them is refused.
- You MUST NOT write a case’s goal, its answer or a check’s exact text into the candidate. The agent has to do the work, not recognise the case.
- You MUST NOT write a rule for a held-out case. You are shown only their score, on purpose: when it stays low while the other cases rise, your rule is too narrow. Make it more general.
- You MUST NOT edit `docs/tune/<slug>/tune.json`, a case, or anything under `proof/` or `runs/`. They are protected, and lilcaddie writes `runs/candidate/` itself.
- You MUST NOT run the agent command or `lilcaddie tune replay` yourself. Only lilcaddie’s measurement counts, and each one costs the user money.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- lilcaddie answers that a gate could not be judged: a command does not run, a case could not be done again, or the definitions changed. Tell the user exactly what it said.
- Two candidates in a row score no better than the text as it stands. Tell the user which checks keep failing: telling the agent has not worked, and a check that runs earlier, or a different agent, might.
- The failing check is itself wrong, so text that satisfies it would make the work worse.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/tune/<slug>/candidate/` holds one file that differs from `.lilcaddie/`: a skill, or a loop file in which only `instructions` differ, changed by at most 40 lines.
- lilcaddie did every case again with it, and over the held-out cases it scores at least 0.05 more than the text as it stands.
- Over all the cases it scores no less than the text as it stands.
- Where tokens were recorded for both, a replay used no more than 10% more with the candidate.
- The cases and the baseline are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The ship phase asks a person to approve the candidate exactly as it was measured here. Changing it after this sends the run back to be measured again.
