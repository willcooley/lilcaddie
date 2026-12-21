# Approve while away — accessibility check

## Scope

The feature has one screen of its own, `site/approve.html`, and changes no other
screen but words in the guide. It was opened in installed Chrome, headless, at
its real address `https://willcooley.github.io/lilcaddie/approve.html`, with the
three files served from this branch, a passkey made in software and requests made
by the engine in a throwaway repository. States: making a passkey; the passkey
made; a decision; a decision signed; a run; a decision of 8,000 characters; no
passkey on this phone (an error); an address cut short (an error, and nothing to
answer).

## Automated checks

| Tool            | Command                                                                         | Screens                                                                                        | Standard                            | Exit code | Violations |
| --------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------- | --------- | ---------- |
| axe-core 4.14.1 | `axe.run` in the page, over DevTools, from a script kept outside the repository | the eight states, each in the light and the dark theme, at 390 and at 320 pixels wide: 32 runs | WCAG 2.2 AA and axe's best practice | 0         | none       |

An earlier run, during the build, found the status line in the dark theme at
1.61 to 1, because the page set no background of its own. That was fixed then.

## Keyboard

| Screen                         | Reached everything             | Order follows the screen | Focus always visible | No trap                                | Result |
| ------------------------------ | ------------------------------ | ------------------------ | -------------------- | -------------------------------------- | ------ |
| A decision                     | yes: Approve, then Reject      | yes                      | yes, 3 pixels        | Tab leaves the page after Reject       | pass   |
| A decision signed with Enter   | yes: the code, then Copy       | yes                      | yes, 3 pixels        | focus moves to the code; Tab leaves it | pass   |
| A run; making a passkey        | yes: one button                | yes                      | yes, 3 pixels        | none                                   | pass   |
| No passkey here; a cut address | yes: Approve again; no control | yes                      | yes                  | none                                   | pass   |

## Names and structure

| Screen            | What I read from the accessibility tree                                                                                                                            | Result |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Every state       | A page title, the language set, one `main`, one level-1 heading that names the state, and a status region that is announced when it changes                        | pass   |
| A decision, a run | Each fact is a term with its text ("Question", "What was chosen", "Why the run stopped (approving starts it again)"); the buttons are named "Approve" and "Reject" | pass   |
| Signed            | A region and level-2 heading "What to do now", a text box named "Your code", a button "Copy the code"; "Copied." is announced                                      | pass   |

Not from the tool: buttons are 358 by 48 pixels or more; nothing is told by
colour alone, since each result is a sentence; nothing moves; the hour a request
lasts can be had again by asking. No real screen reader was used.

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

No findings.

## Verdict

pass: no violation in 32 runs of the tool, and every state can be used from the keyboard.
