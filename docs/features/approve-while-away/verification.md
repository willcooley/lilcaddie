# Approve while away — verification

Done on 2026-12-20 with the built command line (`apps/cli/dist`), run as an
agent's shell runs it, in a throwaway repository named `shop` with a record and a
home of its own. The page was the committed `site/approve.html` in installed
Chrome at its real address, with a passkey made in software. As fixtures, a
script wrote that phone into `approvers.json` and agreed to the definitions,
because the commands for both are a person's and refuse an agent.

"Recorded no answer" means that the only new event was lilcaddie's log of the
command itself, `activity.recorded`, which every command leaves and which voids
no request.

## Functional checks

| Criterion | What I did                                                                                                                | What happened                                                                              | Result                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------- |
| AC-1      | `device link`, Approve on the page, `device answer` with its code                                                         | "Approved decision …, by the phone "phone""; the record holds `decision.approved by phone` | pass                   |
| AC-2      | The same with Reject                                                                                                      | "Rejected decision …, by the phone "phone""                                                | pass                   |
| AC-3      | `device link` with no decision held, Approve, `device answer`                                                             | "Approved run …, by the phone "phone"" for phase `ship`                                    | pass                   |
| AC-4      | That run had stopped (`escalated`)                                                                                        | It became `active`, and the next advance completed it                                      | pass                   |
| AC-5      | `device link <run>` with two decisions held                                                                               | Refused, naming both                                                                       | pass                   |
| AC-6      | `device link`, and `device link <second decision>`                                                                        | Each gave an address for its own decision                                                  | pass                   |
| AC-7      | Opened a decision's address                                                                                               | Question, choice, reason, the run's goal and the repository were shown                     | pass                   |
| AC-8      | Opened a run's address                                                                                                    | Goal, phase, why it stopped, what it rested on and the repository were shown               | pass                   |
| AC-9      | Changed the question in the address to "Rename a button?", signed that, handed the code in                                | Refused; recorded no answer                                                                | pass                   |
| AC-10     | Not done by hand: it needs a damaged record. Its test, "is refused for a run whose residue cannot be read", was run alone | The test passes                                                                            | pass, by its test only |
| AC-11     | A question of 8,000 characters                                                                                            | Cut, and ending "… [truncated 2200 chars]" on the page                                     | pass                   |
| AC-12     | Took the proof out of a real code                                                                                         | Refused as a person's to give; recorded no answer                                          | pass                   |
| AC-13     | Signed with another key; changed the approvers while a run was going                                                      | Both refused; recorded no answer                                                           | pass                   |
| AC-14     | Used one decision's proof for the other; turned an approval into a rejection                                              | Both refused; recorded no answer. Another run and another phase: by their tests            | pass                   |
| AC-15     | Handed the same code in twice                                                                                             | Refused the second time                                                                    | pass                   |
| AC-16     | Handed in a code after another answer had been recorded                                                                   | Refused, saying to ask again                                                               | pass                   |
| AC-17     | Added a file after signing                                                                                                | Refused, saying to ask again. With the file gone the code was taken                        | pass                   |
| AC-18     | Handed a code in with the clock 61 minutes on                                                                             | Refused, saying to ask again                                                               | pass                   |
| AC-19     | `device add --site`, `device add --code` and `device confirm` as an agent                                                 | All refused; nobody was enrolled                                                           | pass                   |
| AC-20     | `approve` and `reject` as an agent                                                                                        | Refused as before; recorded no answer                                                      | pass                   |
| AC-21     | A code of 33,014 characters, given to the engine                                                                          | Refused before it was read. Windows allows no command that long, so not by the command     | pass                   |
| AC-22     | `device link` with no phone enrolled                                                                                      | Refused, saying how a person enrolls one                                                   | pass                   |
| AC-23     | Read the record                                                                                                           | All three answers keep their signature and what was shown                                  | pass                   |
| AC-24     | Ran the record's own checks                                                                                               | `C09` passes: "3 actions, each signed by an enrolled approver"                             | pass                   |
| AC-25     | `status` with a phone enrolled and decisions held                                                                         | Says how the owner answers from the phone, and when to make the link                       | pass                   |

**Not verified, and only the owner can:** a real phone and its passkey prompt;
whether the browser inside the Claude app offers passkeys; and the page as
published, since `willcooley.github.io` serves what is on `main`. Enrolling was
seen on the page's side only: the person's own three commands were run by tests,
not by hand.

## Visual checks

Passes: 20 screenshots, two minor findings. Each was held to the rules of the
visual review skill.

- `screenshots/enroll-ordinary-320.png`, `enroll-ordinary-1280.png` — making a passkey. V-2, minor (R13): the note at the foot speaks of a text the phone signs and an agent wrote, and here there is none.
- `screenshots/enroll-done-320.png`, `enroll-done-1280.png` — the passkey made, its fingerprint, the code.
- `screenshots/decision-ordinary-320.png`, `-768.png`, `-1280.png` — a decision to answer. V-1, minor (R13): "Asked" is written as the record keeps it, "2026-12-21T03:38:28.486Z", and not as the phone would write a time.
- `screenshots/decision-dark-320.png` — the same in the dark theme.
- `screenshots/decision-text-200-320.png` — the same with text at 200%: all of it wraps and none is lost.
- `screenshots/decision-focus-390.png` — keyboard focus on Approve, a 3 pixel ring.
- `screenshots/decision-longest-320.png`, `-1280.png` — the longest text, cut with its mark.
- `screenshots/decision-signed-320.png`, `-1280.png` — after signing: what to do now, and the code.
- `screenshots/decision-error-320.png`, `-1280.png` — the phone does not hold the passkey; the buttons are still there.
- `screenshots/run-ordinary-320.png`, `-1280.png` — a run that stopped, with why.
- `screenshots/address-cut-320.png`, `-1280.png` — an address that lost its end; nothing to sign.

Not checked: R31, since nothing on the page moves; R8, since the page is drawn
once its address is read.

## Integration tests

`pnpm run test`: exit 0. core 2174 passed and 1 skipped (as before this work),
harness 1651, command line 961, viewer 353, MCP server 110, shared 116; none
failed. With every package at once on this machine, one test or another that
this work does not touch has run into its time limit; run one package at a time,
all pass.
