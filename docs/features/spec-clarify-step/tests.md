# Clarifying the specification as a step of the feature flow — tests

## Unit

All in `packages/harness/src/gate_spec_clarified.test.ts`, which runs the gate file itself on a specification written into a temporary folder.

- AC-2 — "refuses a specification with no clarification record, naming the record"
- AC-2 — "refuses when spec.md does not exist"
- AC-1, AC-3, AC-16, AC-17 — "passes a record that names all eight categories and says nothing needed asking"
- AC-4 — "refuses a record that leaves out one of the eight categories, naming it"
- AC-3, AC-4 — "refuses a category given a word other than clear, asked or assumed"
- AC-15 — "refuses a question that has no answer, quoting the question"
- AC-12 — "passes a question that carries its answer"
- AC-18, AC-19 — "counts an answer marked as not confirmed by a person as an answer"
- AC-17 — "refuses a record with no question that does not say nothing needed asking"
- AC-3 — "refuses, for a person to fix, when the loop file gives it no list of categories"

## Integration

All in `packages/harness/src/flows.test.ts`, which installs the feature flow into a temporary project and runs it through the engine.

- AC-1, AC-2 — "a spec with no clarification record does not pass, and the run stays in the spec phase"
- AC-15 — "a spec whose record leaves a question unanswered does not pass"
- AC-3, AC-21 — "only the spec phase carries the clarification gate, with the eight categories"
- AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-16, AC-17, AC-18, AC-19, AC-22 — "the spec skill tells the agent how to clarify, and every harness is given it"
- AC-20 — "the clarify command adds its questions and answers to the record"
- AC-1, AC-21 — the existing tests of the feature flow, which now write a specification with a clarification record (the `SPEC` text) and must still reach every later phase as before
- "all fifteen install side by side: they share their gates and commands" now expects the gate `spec-clarified` among those installed

What these do not prove, and why:

- AC-5 to AC-14, AC-16, AC-18 and AC-19 say what an agent does. The test checks that the skill every harness is given tells it to; whether an agent then does it is not something a test here can decide.
- AC-7: which three points "most change scope, security, privacy or what a person sees" is the agent's judgement. Only the instruction is tested.
- AC-12 and AC-13: the gate does not require the date of an answer or the criterion ids beside it, so a record without them passes. Only the instruction is tested.
- AC-21 for a run already in progress when a project updates its flow is not tested: the engine's refusal of a changed definition is existing behaviour that this change does not touch.

## End to end

None: the integration tests run the real flow through the real engine in a temporary project, which is the only path there is short of an agent session; verification covers that.
