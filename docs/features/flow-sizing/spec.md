# The process fits the change — specification

## Summary

A person who sets a repository up is given the short flow, `quick`, first, with
`feature` and `onboard` beside it, and starting work with a goal and no flow
named begins `quick`. A first set-up no longer depends on security scanners
that are not on the machine, and a `quick` run is held to its size across the
whole run. A new middle flow, `task`, of seven phases, can be started by name
for work too large for `quick` and too small for `feature`.

## Acceptance criteria

Setting a repository up:

- **AC-1** WHEN a person runs `lilcaddie init` in a repository with no
  lilcaddie project THE SYSTEM SHALL install the `quick` flow.
- **AC-2** WHEN a person runs `lilcaddie init` in a repository with no
  lilcaddie project THE SYSTEM SHALL install the `feature` flow.
- **AC-3** WHEN a person runs `lilcaddie init` in a repository with no
  lilcaddie project THE SYSTEM SHALL install the `onboard` flow.
- **AC-4** WHEN `lilcaddie setup` creates the lilcaddie project THE SYSTEM
  SHALL install the same three flows as `lilcaddie init`.
- **AC-5** WHEN `lilcaddie init` has created the project THE SYSTEM SHALL print
  a next step that starts work with a goal and names no flow.
- **AC-6** WHEN `lilcaddie setup` has finished THE SYSTEM SHALL print a next
  step that starts work with a goal and names no flow.
- **AC-7** IF a lilcaddie project already exists THEN THE SYSTEM SHALL leave
  its flows as they are when `lilcaddie init` is run again.

Scanners that are not installed:

- **AC-8** WHEN `lilcaddie init` installs a flow and a security scanner that
  flow names by default is not on the machine THE SYSTEM SHALL install the flow
  with that scanner's command empty.
- **AC-9** WHEN a scanner was left out under AC-8 THE SYSTEM SHALL print the
  name of each scanner left out.
- **AC-10** WHEN a scanner was left out under AC-8 THE SYSTEM SHALL print the
  command that adds it to the flow later.
- **AC-11** WHEN every scanner a flow names by default is on the machine THE
  SYSTEM SHALL install the flow with every scanner command set to its default.
- **AC-12** WHEN a `quick` run reaches its check phase in a project where a
  scanner was left out under AC-8 THE SYSTEM SHALL judge the scanner gate on
  the scanners that remain, without failing for the one left out.

Starting with no flow named:

- **AC-13** WHEN a person runs `lilcaddie start --goal "<text>"` with no flow
  named in a project that has the `quick` flow THE SYSTEM SHALL start a `quick`
  run with that goal.
- **AC-14** IF `lilcaddie start` is run with no flow named in a project that
  has no `quick` flow THEN THE SYSTEM SHALL refuse, start nothing and say how
  to install `quick` or name a flow.
- **AC-15** IF `lilcaddie start` is run with no flow named while a run is live
  THEN THE SYSTEM SHALL refuse exactly as it does when a flow is named.
- **AC-16** WHEN a flow is named THE SYSTEM SHALL start that flow, as it does
  today.

The size of a `quick` run:

- **AC-17** WHEN the size gate of a `quick` run is judged THE SYSTEM SHALL
  count every file changed since the run began, leaving out the run's own page
  under `docs/changes/`.
- **AC-18** IF the files changed since a `quick` run began number more than 10
  THEN THE SYSTEM SHALL fail the size gate with the number counted and the
  limit.
- **AC-19** WHEN a `quick` run changed 9 files in its build phase and 3 other
  files in its check phase THE SYSTEM SHALL fail the size gate in the check
  phase.
- **AC-20** IF what changed since the run began cannot be told THEN THE SYSTEM
  SHALL report the size gate as not judged, not as passed.

The `task` flow:

- **AC-21** WHEN a person runs `lilcaddie flow list` THE SYSTEM SHALL list a
  flow named `task`.
- **AC-22** WHEN a person runs `lilcaddie flow install task` THE SYSTEM SHALL
  install a loop of exactly seven phases, in this order: `spec`, `plan`,
  `tests`, `build`, `review`, `check`, `ship`.
- **AC-23** WHEN the `task` flow is installed THE SYSTEM SHALL install one
  skill for each of its seven phases.
- **AC-24** WHEN the `task` flow is installed THE SYSTEM SHALL install a
  command that starts it from a harness.
- **AC-25** WHEN a `task` run's `spec` phase is judged THE SYSTEM SHALL require
  one document with numbered acceptance criteria.
- **AC-26** WHEN a `task` run's `plan` phase is judged THE SYSTEM SHALL require
  every acceptance criterion of the spec to be named in the plan.
- **AC-27** WHEN a `task` run's `tests` phase is judged THE SYSTEM SHALL run
  the test command itself and require it to fail.
- **AC-28** WHEN a `task` run's `build` phase is judged THE SYSTEM SHALL run
  the test command itself and require it to pass.
- **AC-29** IF a test file is changed during the `build`, `review`, `check` or
  `ship` phase of a `task` run THEN THE SYSTEM SHALL fail that phase.
- **AC-30** IF the files changed since a `task` run began number more than 25
  THEN THE SYSTEM SHALL fail the size gate of the `build` phase with the number
  counted and the limit.
- **AC-31** IF a `task` run changes a dependency manifest, a lockfile, a
  migration, a deployment file, a secret file or a file under `.lilcaddie/` or
  `.github/` THEN THE SYSTEM SHALL fail the size gate of the `build` phase and
  name the file.
- **AC-32** WHEN a `task` run's `review` phase is entered THE SYSTEM SHALL
  require the review to be made from instructions lilcaddie issues to a
  reviewer, as the `feature` flow's review phase does.
- **AC-33** IF the review's verdict is not approval THEN THE SYSTEM SHALL send
  the `task` run back to its `build` phase.
- **AC-34** WHEN a `task` run's `check` phase is judged THE SYSTEM SHALL run
  the security scanners itself and require them clean.
- **AC-35** WHEN a `task` run's `check` phase is judged THE SYSTEM SHALL run
  the integration test command itself and require it to pass.
- **AC-36** WHEN a `task` run's `ship` phase is judged THE SYSTEM SHALL require
  a person's approval.
- **AC-37** WHEN a `task` run is completed THE SYSTEM SHALL have required no
  more than three documents written by the agent: the spec, the plan and the
  review.

What the documents say:

- **AC-38** WHEN a person reads the README's first steps THE SYSTEM SHALL show
  a first run that starts work with a goal and names no flow.
- **AC-39** WHEN a person reads the guide's section on flows THE SYSTEM SHALL
  present `quick`, `task` and `feature` together, with the size of change each
  is for, before the other flows.
- **AC-40** WHEN a person reads the guide's status table THE SYSTEM SHALL state
  of the `task` flow that it is built and has not been run by a model.

## Non-goals

- Moving a run that has outgrown its flow up to the next one automatically. A
  person still ends the run and starts the larger flow.
- Routing rules that choose a flow, and any default routing file.
- Any model deciding how large a change is.
- Changing the `feature`, `bug`, `migration`, `tech-debt` or `security` flows.
- Changing what `lilcaddie flow install` does about scanners when a person
  installs a flow by hand.
- Changing `lilcaddie trust`, or what a person must agree to before a
  repository's definitions run.
- Redesigning the web page or the dashboard.

## Assumptions

- The owner answered these on 2026-12-18: this run builds the front door and
  the middle flow, not moving up; `init` installs `quick`, `feature` and
  `onboard`; a first install leaves out scanners that are not installed and
  says so; the size gate counts per run; the middle flow is named `task`, is
  limited to 25 files, and keeps the separate reviewer.
- With no flow named, `start` begins `quick` whether or not the repository has
  routing rules; `lilcaddie route` stays the way to ask those.
- Leaving out a missing scanner applies to every flow that `init` or `setup`
  installs, not to `quick` alone, so one machine is not told two things.
- The `task` flow's accessibility and visual checks apply only to work that
  has a user interface, as in `feature`.
- `has_ui` is false for this run: what a person sees change is wording, in a
  terminal and in the guide's text. No screen is added or laid out anew.
- The `task` flow keeps its documents in `docs/tasks/<slug>/`.
- "Test file" in AC-29 means what the `feature` flow already protects.

## Open questions

None.
