# A piece of work names where it came from — accessibility check

## Scope

The one screen this change touches: the dashboard's Work page, section
"Waiting to be done" (the queue). Opened in a real browser, the Chrome
installed on this machine run headless, from `lilcaddie view --read-only`
of this worktree's build, in a throwaway repository whose queue held
three pieces: one local piece an agent proposed, one linked piece naming
`acme/app#12`, and one linked piece naming an issue with a name of 93
characters. The linked pieces were added by a script calling the engine,
since no command makes one.

- With content, dark theme, 1,280 pixels wide.
- With content, light theme, 1,280 pixels wide.
- With content, light theme, 320 pixels wide.
- With content, dark theme, 640 pixels wide, which is 1,280 at 200%.

Not opened: a queue with a linked piece that is ready or taken, which
needs `work accept`, a person's command. The label for those states is
the one a local piece has, and a unit test holds that
(`packages/viewer/src/web/plain.test.ts`). The change adds no dialog, no
message and nothing that takes focus.

## Automated checks

| Tool            | Command                                                                                               | Screens                   | Standard                           | Exit code | Violations                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------- | ---------------------------------- | --------- | ------------------------------------------------------------------------------------------ |
| axe-core 4.14.1 | `axe.run(document)` with the rules tagged wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice | Work, dark, 1,280 px      | WCAG 2.2 AA and axe best practices | —         | 0. 38 rules passed. 1 it could not decide: the contrast of a hidden separator dot, not new |
| axe-core 4.14.1 | the same                                                                                              | Work, light, 1,280 px     | the same                           | —         | 0. 38 rules passed. The same 1 undecided                                                   |
| axe-core 4.14.1 | the same                                                                                              | Work, light, 320 px       | the same                           | —         | 0. 35 rules passed. 1 undecided: the contrast of the "Who is working" tab's link, not new  |
| axe-core 4.14.1 | the same                                                                                              | Work, dark, 640 px (200%) | the same                           | —         | 0. 35 rules passed                                                                         |

axe-core is the project's own copy (`packages/viewer` lists it). The loop
file sets no accessibility command, so there is no exit code: axe was run
inside the page over the browser's DevTools connection, by a script kept
outside the repository, and its result read as data.

## Keyboard

| Screen | Reached everything                                                                                                                                                       | Order follows the screen | Focus always visible                                | No trap                                                                          | Result |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------- | ------ |
| Work   | yes: 26 stops with Tab, the side links, the three tabs, then each piece's command and its Copy button in the queue's order. The badges take no focus, as they do nothing | yes                      | yes: each stop has a solid outline of 2 or 3 pixels | yes: after the last stop focus leaves the page and comes round to the first link | pass   |

The pass was made with real Tab key presses in the dark theme at 1,280
pixels. Shift+Tab, Enter and Space were not pressed: the change adds
nothing that acts.

## Names and structure

| Screen | What I read from the accessibility tree                                                                                                                                                                                                                                                                                                                                                                                | Result |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Work   | Title "LilCaddie viewer", language `en`. One level-1 heading, "Work in progress in acme-app"; level-2 headings "Waiting to be done 3", "Nothing running 1" and one more. Each piece is a list item. A local proposed piece reads "Proposed by an agent"; a linked one reads "Proposed" and then "from acme/app#12" as text. The long name is read whole, where the screen cuts it. Six buttons named "Copy", as before | pass   |

Also checked by measuring the page:

- Contrast of the new badge's text on its background: 10.4 to 1 in
  the dark theme and 11.5 to 1 in the light one, worked out from the
  colours the browser computed. The need is 4.5 to 1.
- Nothing is told by colour alone: the badge is words.
- No sideways scrolling at 320 pixels or at 640.
- The badge is not a pointer target and does not move, flash or time out.

## Findings

| ID     | Severity | WCAG   | Where                                                     | Problem                                                                                                                                                                                                                                                       | Resolution                                                                                                                                                            |
| ------ | -------- | ------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Medium   | 1.4.10 | Work page, the `from …` badge of a piece with a long name | At 320 pixels, and at 640, an issue name of 93 characters is cut with an ellipsis, and the page gives a sighted reader no way to see the rest. A screen reader reads it whole, and `work list` shows it whole. A name the length of `acme/app#12` is not cut. | Open. Not fixed in this phase. Letting the badge's text wrap in place of cutting it would show the whole name; it is one class in `work_page.tsx`. Told to the owner. |

## Verdict

pass: no Critical or High finding is open; A11Y-1 is Medium and open, and axe-core found no violation on any of the four views.
