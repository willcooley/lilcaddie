---
name: lilcaddie-migration-accessibility
description: 'Use when a lilcaddie migration run is in its accessibility phase: checking that people who use a keyboard, a screen reader, zoom or high contrast can use what the migration shows, with an accessibility testing tool and by hand, before it is verified.'
---

# Accessibility check

Check that everyone can use what this change shows on a screen: people who cannot use a mouse, cannot see the screen, need it enlarged, or cannot tell colours apart. The standard is WCAG 2.2 at level AA. A tool finds the violations a program can find; you find the rest by using the interface with the keyboard and reading what it tells a screen reader. This phase checks the screens THIS change touches, not the whole application. If the work has no user interface, there is nothing to check, and step 1 says what to do.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `accessibility`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md` and `docs/migrations/<slug>/review.md`.
3. Find every screen, dialog and message this migration touches, from the diff.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the accessibility tool, `__ACCESSIBILITY_COMMAND__`. An empty command is not run.

## 2. Write

If `has_ui` is `true`: exactly one file, `docs/migrations/<slug>/accessibility.md`. In every case: one output, `accessibility_verdict`, and at least one evidence record of kind `accessibility-check`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — accessibility check

## Scope

Each screen and state checked, and the address or the steps that reach it.

## Automated checks

| Tool          | Command                    | Screens                               | Standard    | Exit code | Violations |
| ------------- | -------------------------- | ------------------------------------- | ----------- | --------- | ---------- |
| axe-core 4.10 | `npx playwright test a11y` | orders, orders (empty), export dialog | WCAG 2.2 AA | 0         | none       |

## Keyboard

| Screen        | Reached everything | Order follows the screen | Focus always visible | No trap                                      | Result |
| ------------- | ------------------ | ------------------------ | -------------------- | -------------------------------------------- | ------ |
| Export dialog | yes                | yes                      | yes                  | Escape closes it and focus returns to Export | pass   |

## Names and structure

| Screen | What I read from the accessibility tree                                                                | Result |
| ------ | ------------------------------------------------------------------------------------------------------ | ------ |
| Orders | One level-1 heading "Orders"; the table has column headers; the Export button is named "Export orders" | pass   |

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

## Verdict

pass or fail, and the reason in one sentence.
```

## 3. Steps

1. If the `has_ui` output is `false`: there is nothing to check. Write no file. Call `output_set` with key `accessibility_verdict` and value `not-applicable`, call `evidence_add` with kind `accessibility-check` and the summary "No user interface", call `loop_advance`, and skip every other step.
2. Find the accessibility tool. Use the first of these that exists: the command the loop file sets ("Read first" shows it); a tool this project already has in its manifests or test folder, such as axe-core (`@axe-core/playwright`, `@axe-core/cli`, `cypress-axe`, `jest-axe`, `vitest-axe`), Pa11y (`pa11y`, `pa11y-ci`) or Lighthouse (`lighthouse`, `@lhci/cli`); for an application that is not a web page, the platform’s own checker (Accessibility Inspector on Apple platforms, the accessibility checks of Espresso or Accessibility Scanner on Android). If there is none, STOP and ask the user which to use: you MUST NOT install one, and `npx` of a package the project does not have is installing it.
3. Run the program for real, with data a user would have. Write under "Scope" every screen and state you will check: with content, empty, with an error showing, and with each dialog or menu open.
4. Run the tool against EVERY screen and state under "Scope", set to check WCAG 2.2 level AA (for axe-core the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`). Read its full output. Write one row per run under "Automated checks" with the real command, exit code and count of violations.
5. Go through each screen using ONLY the keyboard: Tab and Shift+Tab to move, Enter and Space to act, the arrow keys inside a menu, a list or a set of tabs, Escape to close. Write one row per screen under "Keyboard". A failure is: something a mouse can do that the keyboard cannot; an order that jumps about the screen; a control whose focus cannot be seen, or is hidden under a fixed header or footer; focus that cannot leave a part of the page; a dialog that opens without focus moving into it, lets focus out behind it, or does not give focus back when it closes.
6. Read what each screen tells a screen reader: take the accessibility tree from your browser tool or the tool’s own report, not the HTML. Write one row per screen under "Names and structure". A failure is: a button, link or field with no name, or a name that differs from the words shown on it; a field whose label is not tied to it; an image that carries meaning with no description, or a decoration that has one; headings that skip a level or more than one level-1 heading; a table of data without header cells; a page without a title or without its language set; an error or a status that appears on screen and is not announced; a custom control that does not say what it is and what state it is in (expanded, selected, checked).
7. Check what neither of those shows: every text and every meaningful icon or outline against its background (4.5 to 1 for text, 3 to 1 for large text and for the parts of controls); nothing told by colour alone; the screen at 200% zoom and at 320 pixels wide without loss or sideways scrolling; every pointer target at least 24 by 24 pixels; anything that needs dragging also works with single clicks; content that appears on hover or focus can be dismissed and can be moved onto; nothing flashes more than three times a second; nothing moves for more than five seconds without a way to pause it; a time limit can be extended; signing in asks for nothing that has to be remembered or solved without another way.
8. Record every violation and every failure under "Findings" with an id `A11Y-1`, `A11Y-2`, …, a severity, its number in WCAG (for example 1.4.3), the screen and element, and what was done. `Critical`: some people cannot use it at all. `High`: they can, with real difficulty. `Medium` and `Low`: it breaks the standard and gets in nobody’s way much. Write "No findings" under the table if there are none.
9. For each tool violation: if it is real, record it. If it is a false positive, record why under "Findings" with resolution "false positive". You MUST NOT fix anything in this phase: the phase that builds does that.
10. Call `evidence_add` with kind `accessibility-check`, a summary naming the tool and its result on each screen, and the tool’s real output in `data`.
11. Call `output_set` with key `accessibility_verdict`: `pass` if no `Critical` or `High` finding is open and every run of the tool exits 0; otherwise `fail`.
12. Call `loop_advance`.

## 4. You MUST

- Run the tool against the running interface, after the latest change. A check of the source code alone is not this check.
- Do the keyboard pass and the accessibility-tree pass yourself, whatever the tool says: a tool finds only the violations a program can find, and passing it does not mean the screen can be used.
- Give every finding its number in WCAG.
- Report a tool you could not run as not run, with the reason, under "Automated checks".
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.

## 5. You MUST NOT

- You MUST NOT write "pass" for a screen or a state you did not open.
- You MUST NOT switch a rule of the tool off, lower the level it checks, or leave a screen out to make it pass. Its command belongs to the loop file, which a person owns.
- You MUST NOT install a tool. If none is there, STOP.
- You MUST NOT hide a problem from the tool in place of fixing it: no `aria-hidden` on something a user needs, no empty description on an image that carries meaning.
- You MUST NOT set `pass` while a `Critical` or `High` finding is open.
- You MUST NOT set `not-applicable` when `has_ui` is `true`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The work has a user interface and no accessibility tool is set, installed or offered by your harness. Tell the user, and name the three commonly used ones: axe-core, Pa11y and Lighthouse.
- You cannot run the migration: no browser, no credentials, no data, no server.
- A violation is real but in a screen this change did not touch. Record it, and tell the user it needs its own run.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- If `has_ui` is `false`: the `accessibility_verdict` output is set, and the evidence record below exists. Nothing else is checked.
- If `has_ui` is `true`: `docs/migrations/<slug>/accessibility.md` exists, with the sections "Scope", "Automated checks", "Keyboard", "Names and structure", "Findings", "Verdict", none empty.
- If `has_ui` is `true` and the loop file sets an accessibility command: lilcaddie runs it, and it exits with code 0. A tool that is not installed fails this check.
- If `has_ui` is `true`: the `accessibility_verdict` output is `pass`. With `fail`, this phase does not pass: after it fails twice, the run returns to the `migrate` phase, which is the intended outcome.
- At least one evidence record of kind `accessibility-check` was added during this visit to the phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `pass` or `not-applicable`, verification begins, and the final audit reads `accessibility.md` where there is one. On `fail`, the `migrate` phase reads its Findings and fixes every Critical and High one; this check then runs again from step 1.
