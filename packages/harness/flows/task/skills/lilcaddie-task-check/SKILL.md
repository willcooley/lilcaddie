---
name: lilcaddie-task-check
description: 'Use when a lilcaddie task run is in its check phase: running the security scanners and the integration tests over a reviewed change, and for work with a user interface taking screenshots and running the accessibility tool, before a person is asked to approve it.'
---

# Check

Run the checks that need the whole change in place: the security scanners, the integration tests and, for work with a user interface, screenshots and the accessibility tool. lilcaddie runs each of them itself, so this phase asks for no document and nothing rests on what you say.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `check`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/tasks/<slug>/spec.md`.
3. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: semgrep, `__SAST_COMMAND__`; trivy, `__SCA_COMMAND__`; gitleaks, `__SECRETS_COMMAND__`; the tests, `__INTEGRATION_COMMAND__`; the screenshots, `__VISUAL_COMMAND__`; the accessibility tool, `__ACCESSIBILITY_COMMAND__`. An empty command is not run.

## 2. Write

No document. If `has_ui` is `true`: screenshots in `docs/tasks/<slug>/screenshots/`.

## 3. Steps

1. Run each scanner the loop file sets, from the repository root, and read its full output. The gate runs them again itself.
2. Run the project's integration test command. Read the output.
3. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` and read each line. The gate runs the same checks. One that needs the running service needs it running now. Treat a rule that fails as you treat a criterion that fails.
4. If the `has_ui` output is `true`: capture one screenshot for each state a user sees (normal, empty, error) into the `screenshots/` folder, as `.png` files.
5. Open and LOOK AT each screenshot. Confirm it shows the change, not a blank page, a spinner or an error.
6. If the `has_ui` output is `true`: run the accessibility tool against every screen this change touches, set to check WCAG 2.2 level AA. Use the command the loop file sets ("Read first" shows it), or a tool this project already has. Then go through each of those screens using only the keyboard.
7. Call `loop_advance`. If a scanner, the integration tests or a tool found a problem in this change, do not fix it here: call `loop_advance` each time it refuses, until the run returns to the `build` phase.

## 4. You MUST

- Read the full output of every command you run.
- Report a scanner you could not run as not run, with the reason.

## 5. You MUST NOT

- You MUST NOT change any code or test in this phase. A failure is fixed in the `build` phase.
- You MUST NOT turn a scanner off, raise its severity threshold, or change its command. The command belongs to the loop file, which a person owns.
- You MUST NOT install a scanner. If one is missing, STOP.
- You MUST NOT save a screenshot you have not looked at.
- You MUST NOT reuse a screenshot from before the latest change.
- You MUST NOT update a baseline or snapshot image to make a visual difference pass. If the difference is intended, STOP and ask the user.
- You MUST NOT write a document in this phase.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A scanner the loop file sets is not installed. Tell the user its name and that the project needs it installed, or that a person must clear its command in `.lilcaddie/loops/` to do without it.
- You find a secret, a key or a credential in the repository. Tell the user where it is at once: it must be revoked, not only deleted.
- A scanner reports something in code this change did not touch. Tell the person: it is theirs to triage.
- The work has a user interface and you cannot run it: no browser, no credentials, no data, no server.
- The work has a user interface and no accessibility tool is set, installed or offered by your harness. Tell the user, and name the three commonly used ones: axe-core, Pa11y and Lighthouse.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- Every scanner the loop file sets exits with code 0. A tool that is not installed fails this check.
- The project's integration test command exits with code 0, without timing out.
- If `has_ui` is `true`: at least one real screenshot exists in `docs/tasks/<slug>/screenshots/`: a real image, at least 200 by 200 pixels, that is not one flat colour. lilcaddie opens each one. Where the loop file names a command that takes the screenshots, only the ones that command writes count.
- If `has_ui` is `true` and the loop file sets an accessibility command: lilcaddie runs it, and it exits with code 0. A tool that is not installed fails this check.
- No test file was added, changed or removed since the phase began.
- The run still changed at most 25 files since it began, the documents in `docs/tasks/<slug>/` not counted, and none of them is a dependency manifest, a lockfile, a migration, a deployment file, a secret file or a file under `.lilcaddie/` or `.github/`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase waits for a person to approve the change. If this phase fails three times, the run returns to the `build` phase, and the review is made again on what is changed there.
