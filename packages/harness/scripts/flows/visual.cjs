// The visual review: a command every flow shares, and the skill that holds
// its method. In the text below, § stands for a backtick.
//
// WHERE THE RULES COME FROM. Each rule under "What to check" is a published
// one, written as what to look for and the number to measure against, as
// they stood in November 2026:
//
//   W3C, Web Content Accessibility Guidelines 2.2, level AA: text contrast
//     (1.4.3), contrast of controls and graphics (1.4.11), colour never the
//     only signal (1.4.1), text at 200% (1.4.4), no sideways scrolling at
//     320 CSS px (1.4.10), text spacing (1.4.12), visible focus (2.4.7) that
//     nothing covers (2.4.11), pointer targets of 24 CSS px (2.5.8), errors
//     named in words (3.3.1) with a way to fix them (3.3.3), flashing (2.3.1).
//   Nielsen Norman Group: the ten usability heuristics (status shown, the
//     user's own words, a way out, consistency, error prevention, nothing to
//     remember, plain error messages), "Placeholders in Form Fields Are
//     Harmful", and the 0.1 s / 1 s / 10 s response-time limits.
//   Apple, Human Interface Guidelines: 44 pt targets, text that enlarges.
//   Google, Material Design 3: 48 dp targets 8 dp apart, and the compact,
//     medium and expanded window widths the three capture widths stand for.
//   Google, web.dev Core Web Vitals: layout shift of 0.1 or less.
//
// The skill states each rule and never names its source: an agent needs what
// to measure, and a name invites it to recite the source instead. When a
// source changes a number, change it here and regenerate.
const {out, APP_CONTEXT_STEP} = require('./lib.cjs');

/** The evidence kind the review is recorded under; the viewer reads it. */
const EVIDENCE_KIND = 'visual-review';

const CAPTURE = [
  'Each state the work shows a user: with ordinary content, with nothing to show yet, while loading, after an error, and after a successful action. Leave out only a state the screen cannot be in.',
  'Each of those at 320 CSS pixels wide and at 1280 wide, and the ordinary state at 768 wide as well. For an application that is not a web page: its smallest and its largest supported window or device.',
  'One with the longest content it must hold: a long name, a large number, many rows, a translated label.',
  'One with keyboard focus on a control, reached with the Tab key and not by clicking.',
  'One with the text enlarged to 200%.',
  'One in each colour theme the application has, such as light and dark.',
  'For a form: one after submitting it with a required field empty and a field filled in wrongly.',
];

const CHECKS = [
  {
    title: 'It shows what was asked for',
    rules: [
      'Everything the request, the specification or a supplied design says a user sees is in a screenshot, where it says it is.',
      'The screen shows real content. A finding is placeholder or leaked text: "lorem ipsum", "TODO", "undefined", "null", "NaN", "[object Object]", a raw key such as §user.name.label§, or a broken image.',
      'It looks like the screens beside it: the same components, colours, spacing and type sizes this application already uses for the same things. Open one existing screen of the same kind and compare.',
    ],
  },
  {
    title: 'Layout',
    rules: [
      'At 320 wide nothing needs sideways scrolling, and nothing is cut off, overlapped or pushed out of its container. A wide table or a map may scroll inside its own area.',
      'With the text at 200% every word can still be read: none is clipped, none overlaps, and no control is lost.',
      'Edges that are meant to line up do, and the same kind of gap is the same size everywhere on the screen.',
      'Things that belong together sit closer to each other than to anything else.',
      'Nothing moves after it first appears: an image, an advertisement or late content has its space kept before it arrives. Compare a capture taken while loading with one taken after.',
      'The longest content wraps or is shortened with a way to read all of it. It does not break the layout.',
    ],
  },
  {
    title: 'Text',
    rules: [
      'Running text is at least 16 CSS pixels on a web page, or the platform’s default size in a native application, and no text at all is smaller than 11.',
      'A line of running text holds 45 to 75 characters, and its line height is at least 1.5 times its size.',
      'The order of importance is plain at a glance: one main heading, headings that step down in size, and one action that stands out as the main one.',
      'The words are the user’s own, not the code’s, and one thing is called by one word everywhere.',
    ],
  },
  {
    title: 'Colour and contrast',
    rules: [
      'Text has a contrast of at least 4.5 to 1 against what is behind it. Text of 24 pixels or more, or bold text of 18.66 or more, needs at least 3 to 1. Text over a picture or a gradient is measured where the contrast is lowest.',
      'The outline of a field, an icon that means something, a focus ring and the mark of a state (selected, on, error) each have at least 3 to 1 against what they touch.',
      'Nothing is told by colour alone. An error, a status, a required field and a link inside text each also have words, an icon or an underline.',
      'Every check here holds in each colour theme.',
    ],
  },
  {
    title: 'Controls',
    rules: [
      'Everything that can be clicked is at least 24 by 24 CSS pixels, or has that much room to itself. On a touch screen it is at least 44 by 44 points (48 by 48 on Android), with 8 between neighbours.',
      'The control with keyboard focus shows it with a mark at least 2 pixels thick that has 3 to 1 against the unfocused control, and no fixed header, footer or banner covers it.',
      'A control looks like what it is: a button like a button, a link like a link. A disabled control can be told from an enabled one, and the selected item from the rest.',
      'There is a visible way back, out, or to cancel. An action that destroys something asks first or can be undone.',
      'The user can tell where they are: the screen has a title, and the current item in the navigation is marked.',
    ],
  },
  {
    title: 'Forms',
    rules: [
      'Every field has a label outside it that stays while the user types. Text inside an empty field is a hint, never the only label.',
      'An error message is beside its field, says in words what is wrong and how to put it right, and what the user typed is still there.',
      'Required fields are marked, and a field that wants a format shows it before the user gets it wrong.',
    ],
  },
  {
    title: 'States and feedback',
    rules: [
      'Anything that takes longer than a second shows that it is working. Anything that takes longer than ten shows how far it has got and how to stop it.',
      'A screen with nothing in it says what belongs there and what to do first. It is not a blank area.',
      'An error says what happened in the user’s words and what they can do next. It shows no error code alone and no stack trace.',
      'After an action the screen shows that it worked: the new item appears, or a message says so.',
    ],
  },
  {
    title: 'Movement',
    rules: [
      'Nothing flashes more than three times in a second.',
      'With the system’s reduce-motion setting on, movement that is only decoration stops. Check this only if your browser tool can turn that setting on; otherwise list it as not checked.',
    ],
  },
];

const numberedRules = () => {
  let number = 0;
  return CHECKS.map(
    group =>
      `### ${group.title}\n\n${group.rules
        .map(rule => `- **R${++number}.** ${rule}`)
        .join('\n')}`
  ).join('\n\n');
};

out(
  'shared',
  'commands/looprig-visual.md',
  `
---
description: "Check a user interface by eye: take screenshots of it, hold each to the rules of good interface design, and report what breaks them"
---
Review how this looks and behaves on screen: $ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§. A run is not needed. If one is active, this review is
   recorded in it and its pictures show on that run's page in §looprig view§.
2. ${APP_CONTEXT_STEP}
   Skip this step if you have already called it in this session.
3. Settle what to look at. It is what I named above. If I named nothing, it
   is the screens the active run changed. If there is neither, STOP and ask
   me which screen.
4. Use the §looprig-visual-review§ skill. Follow it exactly: it says how to
   take the screenshots, what to check in each one, and how to report.

Rules:

- You MUST NOT fix what you find. Report it. I decide what is fixed, and in a
  run it is fixed in the phase that builds.
- You MUST NOT call §loop_advance§, §loop_start§ or §output_set§.
- You MUST NOT install a browser, a package or a tool to take the
  screenshots. If nothing here can take them, STOP and tell me.
`
);

out(
  'shared',
  'skills/looprig-visual-review/SKILL.md',
  `
---
name: looprig-visual-review
description: Use when a user interface has to be checked by eye: after building or changing a screen, in a looprig verification phase whose work has a user interface, or when someone asks whether a page looks right, is usable, is accessible or follows good design practice. It says which screenshots to take, the rules each one is held to, and how to record the result.
---

# Reviewing a user interface from screenshots

Passing tests show the code does what the tests say. This shows what a
person sees: you run the interface, photograph it in the states and at the
widths people meet it in, and hold every picture to the rules below. Each
rule is something you can see or measure. A rule you did not check is
reported as not checked, never as passed.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Find a way to take the pictures

Use the first of these that this repository or your harness has:

1. The project's own screenshot command. §loop_status§ names it when the
   loop has one (the §visual-check§ gate's command), and §app_context§ and
   the package manifests show a browser test tool such as Playwright,
   Cypress, Puppeteer or Storybook.
2. A browser tool your harness gives you: one that opens a page, sets the
   window's size and saves a screenshot.
3. A screenshot tool for the platform, for an application that is not a web
   page.

If there is none, STOP and tell the user what is missing. You MUST NOT
install one, and you MUST NOT review from the code alone and call it a
visual review.

## 2. Run it and capture

1. Start the application the way §app_context§ says it is run. Use data a
   real user would have, not an empty database, unless the empty state is
   what you are capturing.
2. Save every picture as a §.png§ into one folder: the run's own
   §screenshots/§ folder when a run is active and has a folder under
   §docs/§; otherwise §docs/visual-review/<a-short-name>/§.
3. Name each file for what it shows: §<screen>-<state>-<width>.png§, for
   example §orders-empty-320.png§.
4. Capture:
${CAPTURE.map(item => `   - ${item}`).join('\n')}
5. Open and LOOK AT every picture. One that shows a blank page, a spinner
   that never ended, a login wall or the wrong screen is taken again, not
   reviewed.

## 3. What to check

Go through every rule for every picture it can apply to. Measure where a
rule gives a number: read the colours, sizes and spacing from the running
page when your browser tool can (the computed styles of the element), and
work the contrast out from the two colours. Where you can only judge from
the picture, say "by eye" in the finding.

${numberedRules()}

## 4. Write the findings

A finding is one rule broken in one place. Give each:

- an id, §V-1§, §V-2§, in the order found
- how much it matters:
  - **Critical**: a user cannot read it, cannot operate it, or cannot finish
    what they came to do
  - **Important**: a rule is broken and the user can still finish
  - **Minor**: it is correct and could be better
- the screenshot it is in, and where in it: the element, in words a person
  can find it by
- the rule, by its number, and what you measured: "R14: grey #9A9A9A on
  white is 2.8 to 1, needs 4.5"
- what would put it right, in one sentence

The review **passes** when there is no Critical and no Important finding.

## 5. Record it

When a run is active, call §evidence_add§ once, with kind §${EVIDENCE_KIND}§,
a one-line summary such as "Visual review of the orders page: 9 screenshots,
1 important finding, does not pass", and §data§ set to JSON in exactly this
form. §looprig view§ reads it to show the pictures and the findings on the
run's page, so a file path here must be the path from the repository's root
to a picture you saved:

§§§json
{
  "verdict": "fail",
  "screenshots": [
    {
      "file": "docs/features/order-export/screenshots/orders-empty-320.png",
      "shows": "The orders page with no orders, 320 wide"
    }
  ],
  "findings": [
    {
      "id": "V-1",
      "severity": "important",
      "file": "docs/features/order-export/screenshots/orders-empty-320.png",
      "where": "The Export button",
      "rule": "R18",
      "problem": "It is 20 by 20 pixels and touches the Filter button; it needs 24 by 24",
      "fix": "Give the button 24 by 24 and 8 of space"
    }
  ],
  "notChecked": ["R31: this browser tool cannot turn reduce-motion on"]
}
§§§

§verdict§ is §pass§ or §fail§. §severity§ is §critical§, §important§ or
§minor§. When no run is active nothing can be recorded: say so in the report.

## 6. Report

Tell the user, in this order:

1. One line: passes or does not pass, how many screenshots, and the folder
   they are in.
2. One table of the findings, most serious first, with the columns: ID,
   Severity, Screenshot, Where, Rule and what was measured, Fix. With none,
   write "No findings."
3. What was not checked, and why.
4. When a run is active: that the pictures are on the run's page in
   §looprig view§.

In a verification phase, also write each finding under "Visual checks" in
§verification.md§ beside its screenshot. A Critical or Important finding is
a visual check that failed: write "fail", not "pass".

## 7. You MUST

- Review the interface as it is after the latest change. Take the pictures
  again if any code changed since they were taken.
- Give every finding the measurement or the observation it rests on.
- Report a rule you could not check under "not checked", with the reason.

## 8. You MUST NOT

- You MUST NOT report a finding you did not see in a picture or measure on
  the running page. "No findings" is a valid review.
- You MUST NOT pass a rule because the code looks as if it would satisfy it.
- You MUST NOT change any code, style or test while reviewing. Fixing is
  separate work, and the pictures must show what was reviewed.
- You MUST NOT update a baseline or snapshot image to make a visual
  difference pass. If the difference is intended, STOP and ask the user.
- You MUST NOT put a secret, a real person's details or a customer's data in
  a screenshot. Use made-up data.
- You MUST NOT install a browser, a package or a tool. Ask the user.
`
);

module.exports = {EVIDENCE_KIND};
