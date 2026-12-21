# Honest verdicts — specification

## Summary

A passed gate says no more than was checked. The person approving a run sees,
in the run report and at the approval prompt, every exception the run rested
on and the basis of each pass; an observed command no longer counts when the
work changed while it ran; a loop can hold fixed the project files that give
its gate commands their meaning. One page states what lilcaddie trusts and the
holes known today, and lilcaddie's own rules and record are tested against a
plain model.

Words used below, each with one meaning:

- **Tree**: the files of the checkout, as lilcaddie fingerprints them for
  freshness today.
- **Observed record**: evidence lilcaddie made itself by running a command.
- **Exception**: a waiver, a break-glass, a repin, or a change accepted under a
  break-glass.
- **Basis**: what a pass stood on. One of: `observed`, `reported` (the agent's
  own word), `exit-code` (a command's exit code and nothing else), `files`
  (the content of files), `approval` (a person's decision).
- **Residue**: the list of a run's exceptions together with every pass whose
  basis is `reported` or `exit-code` and every gate that was judged but not
  enforced.
- **Meaning file**: a project file a loop names because it decides what a gate
  command does.

## Acceptance criteria

### Observed commands

- **AC-1** WHEN an agent or a person asks lilcaddie to observe a command a gate of the current phase names, and the tree is the same after the command as before it, THE SYSTEM SHALL store one observed record bound to that tree.
- **AC-2** IF the tree after an observed command differs from the tree before it, in any file other than those lilcaddie already excuses when judging gates, THEN THE SYSTEM SHALL refuse with an error that says the work changed while the command ran.
- **AC-3** IF an observed command is refused under AC-2 THEN THE SYSTEM SHALL store no observed record that an evidence gate counts.
- **AC-4** IF an observed command is refused under AC-2 THEN THE SYSTEM SHALL name in the error up to 10 of the files that changed.
- **AC-5** IF an observed command is refused under AC-2 THEN THE SYSTEM SHALL say in the error's hint to stop editing and observe the command again.
- **AC-6** IF the caller asks to observe a command no gate of the current phase names THEN THE SYSTEM SHALL refuse as it does today, storing nothing.

### Residue in the report

- **AC-7** WHEN a run report is rendered THE SYSTEM SHALL list every waiver in force for the run, each with its scope, its reason, who recorded it, and whether a person confirmed it.
- **AC-8** WHEN a run report is rendered THE SYSTEM SHALL list every break-glass recorded for the run, each with its reason, its paths and its expiry.
- **AC-9** WHEN a run report is rendered THE SYSTEM SHALL list every repin of the run, each with who made it and when.
- **AC-10** WHEN a run report is rendered THE SYSTEM SHALL list every change accepted under a break-glass, each with its path.
- **AC-11** WHEN a run report is rendered THE SYSTEM SHALL show, for each gate result, its basis.
- **AC-12** WHEN a run report is rendered THE SYSTEM SHALL mark each gate result that was judged but not enforced as "not enforced".
- **AC-13** IF a run has no exceptions THEN THE SYSTEM SHALL write "None" under the report's exceptions heading.
- **AC-14** WHEN the same run is rendered twice with no new records THE SYSTEM SHALL produce the same bytes both times.
- **AC-15** IF a run has more than 200 residue entries THEN THE SYSTEM SHALL list the first 200 in record order, followed by one line stating how many more there are.

### Residue at approval

- **AC-16** WHEN a person asks to approve a run THE SYSTEM SHALL print the run's residue before it records the approval.
- **AC-17** IF the residue is empty THEN THE SYSTEM SHALL print one line saying the run rested on no exceptions and no reported or exit-code-only passes.
- **AC-18** IF an agent asks to approve a run THEN THE SYSTEM SHALL refuse as it does today, recording no approval.
- **AC-19** WHEN a person asks for the residue of a run without approving THE SYSTEM SHALL print the same residue the approval prompt prints.

### Basis in pass messages

- **AC-20** WHEN a command gate passes on a command's exit code alone THE SYSTEM SHALL say in the pass message that it was judged by exit code only.
- **AC-21** WHEN the mutation-score gate passes with no mutation command set THE SYSTEM SHALL say in the pass message that the score is as the agent reported it.
- **AC-22** WHEN the mutation-score gate passes with a mutation command set THE SYSTEM SHALL say in the pass message that the command exited 0 while the score itself is as the agent reported it.
- **AC-23** WHEN the mutation-score gate returns a result THE SYSTEM SHALL record the basis `reported` for the score in the result's evidence.
- **AC-24** WHEN a gate passes because an output the agent set makes it not apply THE SYSTEM SHALL name that output and its value in the pass message, with the basis `reported`.

### Meaning files

- **AC-25** WHEN a loop names meaning files and a run of it starts THE SYSTEM SHALL record a hash of each named file that exists, together with the names of those that do not.
- **AC-26** WHEN a meaning file's content differs from what was recorded at the start of the run THE SYSTEM SHALL refuse to judge the phase, with the same drift error a changed gate gives today.
- **AC-27** WHEN a meaning file that did not exist at the start of the run exists now THE SYSTEM SHALL treat that as drift.
- **AC-28** WHEN a person repins a run THE SYSTEM SHALL record the meaning files' current hashes as the run's new pins.
- **AC-29** IF an agent asks to repin THEN THE SYSTEM SHALL refuse as it does today, changing no pin.
- **AC-30** IF a loop names no meaning files THEN THE SYSTEM SHALL behave as it does today.
- **AC-31** IF a loop names more than 50 meaning-file patterns THEN THE SYSTEM SHALL refuse the loop at validation, naming the limit.
- **AC-32** IF a meaning-file pattern reaches outside the repository THEN THE SYSTEM SHALL refuse the loop at validation.
- **AC-33** IF the patterns of a loop match more than 500 files at the start of a run THEN THE SYSTEM SHALL refuse to start the run, naming the count and the limit.
- **AC-34** WHEN the drift error is given for a meaning file THE SYSTEM SHALL name the file in the error.
- **AC-35** WHEN project definitions are compared with the base branch in CI THE SYSTEM SHALL leave meaning files out of that comparison.

### The threat-model page

- **AC-36** WHEN the documents are built THE SYSTEM SHALL include one threat-model page with the headings "What a passed run guarantees", "What is trusted" and "Known holes".
- **AC-37** WHEN the test suite runs THE SYSTEM SHALL fail if the security policy, the guide's security section or the architecture document lacks a link to the threat-model page.
- **AC-38** WHEN the test suite runs THE SYSTEM SHALL fail if an entry under "Known holes" lacks a status of "open" or "closed".

### Tests against a model

- **AC-39** WHEN the test suite runs THE SYSTEM SHALL compare the decision made after gates are judged with a plain model of the loop policy, for at least 1,000 generated cases.
- **AC-40** IF a generated case makes the decision differ from the model THEN THE SYSTEM SHALL fail the test, printing the smallest case found.
- **AC-41** WHEN conformance is checked THE SYSTEM SHALL rebuild, from the events alone, the stored rows for evidence, outputs, approvals, waivers, gate results and break-glass.
- **AC-42** IF a stored row's content differs from the row rebuilt from its events THEN THE SYSTEM SHALL report the table, the row's id and the fields that differ.
- **AC-43** WHEN conformance is checked on a record of 10,000 events THE SYSTEM SHALL finish the rebuild comparison within 5 seconds, measured on the machine running the check.
- **AC-44** IF a table cannot be rebuilt because its events do not carry a field THEN THE SYSTEM SHALL report that table as "not comparable", naming the field.
- **AC-45** IF a loop file's `onFail` would send a run from a phase to a later phase THEN THE SYSTEM SHALL refuse the loop, naming the phase and the phase it would go to.

## Non-goals

- Making lilcaddie a security boundary against an agent that sets out to defeat
  it.
- Changing a shipped flow to demand observed records where it accepts the
  agent's report today, or adding meaning files to a shipped flow.
- Reading a mutation tool's own report to measure the score.
- Formal proof, or any use of Rattle or a proof tool.
- Fixing a hole the threat-model page lists that is not named in the
  acceptance criteria above. The clock an agent can set, rows trusted without
  their event, and human-only checks resting on the environment are written
  down as open.
- Mutation testing of lilcaddie's own test suites.
- Any change to the viewer's screens other than showing a run's residue where a
  person approves the run (decision D-11).

## Assumptions

- A screen changes: the viewer's approval and the device approval page show a
  run's residue (AC-16, decision D-11). The run recorded `has_ui` as `false` in
  the spec phase, before that decision, and only that phase may set it; the two
  screens are checked by screenshot in the verify phase instead. Everything else
  that changes is text in a terminal and in a rendered report file.
- A change to a meaning file during legitimate work (adding a dependency, say)
  stops the run until a person repins. That is the cost of holding the file
  fixed, and why no shipped flow names any in this work.
- The files excused in AC-2 are exactly those lilcaddie already excuses when it
  checks whether the tree moved while gates were judged.
- The five basis words are the engine's own. A word a gate states outside them
  is shown as stated, and its pass is listed in the residue. A result that states
  none takes the basis its built-in gate type gives, and a custom gate's is
  `files`.
- The limits of 10 named files, 200 residue entries, 50 patterns and 500
  matched files are defaults chosen here.
- Generated-case testing may need a new development dependency. Adding one is
  the owner's to approve; the plan phase asks before relying on it.
- AC-43's 5 seconds is a default chosen here for a record ten times the size
  of a long run.

## Open questions

None.
