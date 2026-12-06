# A specification is held to the quality of its acceptance criteria — tests

## Unit

All in `packages/harness/src/gate_criteria_verifiable.test.ts`, which runs the
gate file on a specification written to a temporary folder.

- AC-1, AC-9 — "when every criterion has a verification of a known kind"
- AC-9 — "when a verification by hand gives steps to carry out"
- AC-6 — "when a verification says more than an empty phrase" (just past the boundary of AC-6: it passes)
- AC-7 — "when a technical claim is verified by a test" (the other side of AC-7: it passes)
- AC-11 — "when a listed word stands inside quotation marks or code marks"
- AC-10 — "when a listed word is only part of a longer word"
- AC-13 — "when it holds exactly 200 criteria"
- AC-2 — "a word of taste, naming the criterion and the word"
- AC-10 — "a word of taste in capitals"
- AC-1, AC-2 — "a word of taste on the second line of a criterion"
- AC-11 — "a listed word outside the quotation marks beside one inside them"
- AC-3 — "no verification, naming the criterion"
- AC-4 — "a verification of no known kind, naming the three kinds"
- AC-5 — "a verification that says nothing after its kind"
- AC-6 — "a verification that says only an empty phrase, naming the phrase"
- AC-7 — "a technical claim verified by hand, naming the criterion and the word"
- AC-1, AC-8 — "every refused criterion in the one refusal, and not the sound one between them"
- AC-14 — "201 criteria, naming the limit of 200"
- AC-1 — "a specification that does not exist"
- AC-2 — "and leaves the specification as it was written" (a refusal changes nothing stored)

Two cases of correct work the gate must not block, run by
`packages/harness/src/false_blocks.test.ts`:

- AC-11 `packages/harness/fixtures/false-blocks/criteria-verifiable--quoted-word.json`
- AC-10 `packages/harness/fixtures/false-blocks/criteria-verifiable--word-inside-a-word.json`

## Integration

- AC-1, AC-15 `packages/harness/src/flows_trace.test.ts` — "is named by the feature loop's spec phase, and by no other phase of any flow"
- AC-12 `packages/harness/src/flows_trace.test.ts` — "is shown to the agent whole: the spec skill names every kind, word and phrase it uses"
- AC-1 `packages/harness/src/flows.test.ts` — "all fifteen install side by side: they share their gates and commands" (the installed gates include the new one)
- AC-1, AC-2, AC-3, AC-8 `packages/harness/src/flows.test.ts` — "a spec whose criteria cannot be judged does not pass, and each is named" (through the engine, and the run stays in `spec`)
- AC-9 `packages/harness/src/flows.test.ts` — "a spec whose criteria can each be judged passes its phase"

## End to end

None new: the feature flow is already driven from idea to its end in
`packages/harness/src/flows.test.ts` with the `SPEC` these tests changed, which
now carries a `Verified by` line under each criterion; that drive covers AC-9
and AC-15 for every later phase.
