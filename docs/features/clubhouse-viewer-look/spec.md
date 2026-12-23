# Clubhouse in the viewer's look — specification

## Summary

Every page of Clubhouse, the sign-in page included, takes the viewer
dashboard's colours, type, spacing, controls and icons, in its dark and its
light scheme, and gets the viewer's way of choosing between them. What each
page holds, in what order, and what each control does stay as they are.

## Acceptance criteria

Colours here are the values of lilcaddie's one theme, which the viewer shows:
in the dark scheme paper `#12141c`, panel `#1a1d28`, ink `#eeeef4`, soft
`#9ea2b4`, rule `#2a2e3d`, accent `#a98bf5`, proceed `#2fd6c8`, caution
`#e8a942`, danger `#f2766c`; in the light scheme paper `#f7f6fb`, panel
`#ffffff`, ink `#1e2230`, soft `#5b6072`, rule `#e4e2ee`, accent `#6d3fc0`,
proceed `#06756e`, caution `#935700`, danger `#c0362c`. They are measured as
the computed style of the element in a browser.

- **AC-1** WHEN any Clubhouse page is shown in the dark scheme THE SYSTEM SHALL paint the page's background in the dark paper colour.
- **AC-2** WHEN any Clubhouse page is shown in the light scheme THE SYSTEM SHALL paint the page's background in the light paper colour.
- **AC-3** WHEN a page is shown THE SYSTEM SHALL draw its main text in the scheme's ink colour.
- **AC-4** WHEN a page shows secondary text (a time, a count, a hint, a column heading) THE SYSTEM SHALL draw it in the scheme's soft colour.
- **AC-5** WHEN a page shows a card, a table, a menu or a dialog THE SYSTEM SHALL paint its surface in the scheme's panel colour.
- **AC-6** WHEN a page shows a card, a table, a menu or a dialog THE SYSTEM SHALL edge it with a 1 pixel line in the scheme's rule colour.
- **AC-7** WHEN a page shows its main action (Add, Link a checkout, Make a project, Sign in, the confirming button of a dialog) THE SYSTEM SHALL paint that button in the scheme's accent colour.
- **AC-8** WHEN the navigation bar is shown THE SYSTEM SHALL mark the current page's item in the scheme's accent colour.
- **AC-9** WHEN a run's state is shown THE SYSTEM SHALL show it as a word in a badge coloured by its tone: proceed for active and completed, caution for paused and escalated, danger for failed and aborted.
- **AC-10** WHEN an action would remove something THE SYSTEM SHALL paint its confirming button in the scheme's danger colour.
- **AC-11** WHEN a page is shown THE SYSTEM SHALL set its running text in the viewer's body font, Inter where the browser has it, at the viewer's body size for the same window width.
- **AC-12** WHEN a page shows an identifier, a commit, an address or a key's fingerprint THE SYSTEM SHALL set it in the viewer's monospace font.
- **AC-13** WHEN a page shows a heading THE SYSTEM SHALL set it in the viewer's heading size and weight for that level.
- **AC-14** WHEN a page shows a button, a card, a menu or a dialog THE SYSTEM SHALL give it the corner radius the viewer gives the same kind of element.
- **AC-15** WHEN the navigation bar, a section's Add button, a row's menu button, the account menu button or the scheme control is shown THE SYSTEM SHALL show beside or in it the icon the viewer uses for the same idea, from the same icon set.
- **AC-16** WHEN an icon is shown THE SYSTEM SHALL keep the control's accessible name as it was.
- **AC-17** WHEN a person has not chosen a scheme THE SYSTEM SHALL show the scheme the operating system prefers.
- **AC-18** WHEN the operating system's preference changes while a page is open and the person has not chosen a scheme THE SYSTEM SHALL change to the new preference without a reload.
- **AC-19** WHEN the person uses the scheme control THE SYSTEM SHALL change the page to the other scheme.
- **AC-20** WHEN a person who chose a scheme opens a Clubhouse page again in the same browser THE SYSTEM SHALL show the scheme they chose.
- **AC-21** IF the browser refuses to keep the choice THEN THE SYSTEM SHALL still change the open page's scheme.
- **AC-22** IF the kept choice is neither light nor dark THEN THE SYSTEM SHALL follow the operating system's preference.
- **AC-23** WHEN any page is shown THE SYSTEM SHALL show the same text, controls and links, in the same order, as before this change.
- **AC-24** WHEN a person uses any control THE SYSTEM SHALL do what that control did before this change.
- **AC-25** WHEN a control has keyboard focus THE SYSTEM SHALL mark it with an outline at least 2 pixels thick with a contrast of at least 3 to 1 against what is beside it, in both schemes, menu items included.
- **AC-26** WHEN a page is shown in either scheme THE SYSTEM SHALL give its text a contrast of at least 4.5 to 1 against its background, or 3 to 1 for text of 24 pixels or more.
- **AC-27** WHEN a page is shown 320 pixels wide, or with its text at 200%, THE SYSTEM SHALL show it with no sideways scrolling of the page and no text cut off.
- **AC-28** WHEN a page is loaded THE SYSTEM SHALL request its fonts and icons only from the Clubhouse server itself.
- **AC-29** WHEN a page is shown with the operating system's reduced-motion setting on THE SYSTEM SHALL show menus and dialogs opening without animation.

## Non-goals

- Any change to the Clubhouse server: its API, its data or its sign-in.
- Rewriting the Clubhouse page in React, or sharing components between the
  viewer and Clubhouse while they run.
- Changing the viewer's own look.
- New pages, new content, or a different order of content on Clubhouse.
- A rate limit on sign-in, and the open accessibility finding on refused
  fields.

## Assumptions

- Clubhouse follows the viewer's text sizes, which are below 16 pixels for
  running text on a wide window. The owner asked for the viewer's look; a
  visual review that holds running text to 16 pixels will note it.
- The scheme choice is kept in the browser, as the viewer keeps its own, and
  only for Clubhouse's own address. Nothing about it is sent to the server.
- The theme control sits where the viewer puts its own, in the page's frame,
  and is offered on the sign-in page too.
- Where Clubhouse has an element the viewer has no counterpart for, it takes
  the viewer's nearest element of the same kind (a dialog's form takes the
  viewer's form fields).

## Open questions

None.
