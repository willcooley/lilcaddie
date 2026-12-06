# A component kit with no strings attached — specification

## Summary

The dashboard's controls and icons stop coming from the former kit and come
from the open kit and its icon set instead. A person using the dashboard sees
the same pages in the same colours and typeface and can do the same things;
only small details of how a control is drawn may differ. The repository and
its documents no longer carry or name the former kit.

In this file, "the former kit" is the design vendor's kit the controls and
icons come from today, "the open kit" is the kit the owner chose to replace
it, and "the dashboard" is the page `lilcaddie view` serves.

## Acceptance criteria

- **AC-1** WHEN the dashboard is built THE SYSTEM SHALL produce a page whose
  scripts and styles contain no code from the former kit.
- **AC-2** WHEN the dashboard is built THE SYSTEM SHALL produce a page in
  which every icon comes from the open kit's icon set.
- **AC-3** WHEN the repository's tracked files are searched for the former
  kit's name, without regard to case, THE SYSTEM SHALL return no match.
- **AC-4** WHEN the repository's declared dependencies are listed THE SYSTEM
  SHALL list no package published by the former kit's vendor.
- **AC-5** WHEN a reader opens the dashboard package's own document THE
  SYSTEM SHALL name the open kit as the source of the controls.
- **AC-6** WHEN a reader opens the dashboard package's own document THE
  SYSTEM SHALL state the licence of the open kit.
- **AC-7** WHEN a reader opens the dashboard package's own document THE
  SYSTEM SHALL state the licence of the icon set.
- **AC-8** WHEN the copied source of the open kit is present in the
  repository THE SYSTEM SHALL hold a copy of that kit's licence text beside
  it.
- **AC-9** WHEN any page of the dashboard is shown THE SYSTEM SHALL draw
  every control in colours taken from lilcaddie's own palette.
- **AC-10** WHEN any page of the dashboard is shown THE SYSTEM SHALL set its
  text in the typeface the dashboard uses today.
- **AC-11** WHEN the person's system asks for a dark appearance THE SYSTEM
  SHALL show every page of the dashboard in lilcaddie's dark colours.
- **AC-12** WHEN the person's system asks for a light appearance THE SYSTEM
  SHALL show every page of the dashboard in lilcaddie's light colours.
- **AC-13** WHEN any page of the dashboard is shown in a window 375 pixels
  wide THE SYSTEM SHALL show its content without the page scrolling sideways.
- **AC-14** WHEN any page of the dashboard is shown in a window 1280 pixels
  wide THE SYSTEM SHALL show its content without the page scrolling sideways.
- **AC-15** WHEN any page of the dashboard is checked by the automated
  accessibility check the project already runs THE SYSTEM SHALL report no
  violation.
- **AC-16** WHEN a person moves through any page of the dashboard with the
  keyboard alone THE SYSTEM SHALL let them reach every control a pointer can
  reach.
- **AC-17** WHEN a control has keyboard focus THE SYSTEM SHALL show a visible
  focus mark on it.
- **AC-18** WHEN a person opens a dialog THE SYSTEM SHALL keep keyboard focus
  inside it until it is closed.
- **AC-19** WHEN a person presses Escape in an open dialog, menu or list of
  choices THE SYSTEM SHALL close it.
- **AC-20** WHEN a person closes a dialog THE SYSTEM SHALL return keyboard
  focus to the control that opened it.
- **AC-21** WHEN a person uses any page of the dashboard THE SYSTEM SHALL
  offer every action that page offered before the change.
- **AC-22** WHEN a person uses any page of the dashboard THE SYSTEM SHALL
  show every piece of information that page showed before the change.
- **AC-23** WHEN a control shows only an icon THE SYSTEM SHALL give it a name
  a screen reader announces.
- **AC-24** IF a page has nothing to show THEN THE SYSTEM SHALL show the same
  empty message it showed before the change.
- **AC-25** IF a page is still loading THEN THE SYSTEM SHALL show a loading
  mark that a screen reader announces.
- **AC-26** WHEN the project's whole check is run after the change THE SYSTEM
  SHALL finish with exit status 0.

## Non-goals

- New pages, new controls or new things the dashboard can do.
- A new look: colours, typeface and layout stay, apart from small
  differences in how a control is drawn.
- Changes to the project's web page or its guide beyond removing the former
  kit's name.
- Replacing the library that draws the run diagram.
- A legal opinion on the former kit.
- Changes to what the dashboard reads or stores, or to who may use it.

## Assumptions

- The former kit is Untitled UI (its React components and its icons). The
  open kit is shadcn/ui and the icon set is Lucide; the owner chose both on
  2026-12-05 after seeing their licences and use.
- AC-3 covers files tracked by git, and leaves out the lockfile's record of
  packages no longer depended on (there is none once AC-4 holds), this
  feature's own documents under `docs/features/open-component-kit/`, and
  earlier features' documents, which are a record of what was true then.
- No criterion reads or changes stored data or accepts new input, so there
  are no criteria about who may do so or about input size: the dashboard's
  existing rules for both are untouched.
- "The typeface the dashboard uses today" and "lilcaddie's own palette" mean
  the values the dashboard's theme defines at the commit this run started
  from.
- The widths 375 and 1280 pixels stand for "phone" and "desktop", as the
  project's visual checks use them.

## Open questions

None.
