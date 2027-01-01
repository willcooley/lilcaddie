# Site themes, design rules and web page design

**Status: proposed on 2026-12-31. Steps 1 and 2, the reader and the CSS
(`lilcaddie design check` and `design build`), are built; nothing else here
is.** The claims about
lilcaddie were read from the code at `origin/develop` (`4f3c6a2`) and are
cited by `path:line`, as it was before step 1. The claims about design.md were read from its source at
`326ec860` (release 0.5.0); its tool was not run. The claims about the `yaml`
package were read from its documentation and the npm registry, not tried.

## What it is for

The owner asked for three things: a pack of design rules, a flow for a web
designer, and a flow that builds a site's theme. All three need one thing
first: a written theme that a machine can read and a person has agreed to.

Without one, an agent picks colours and sizes again on every page, and
nothing can say that a page is off-theme, because nothing says what the theme
is.

## The design in short

1. **The theme is one file, `DESIGN.md`, at the repository's root.** It is
   written in Google's open [design.md](https://github.com/google-labs-code/design.md)
   format: values in YAML, reasons in prose. Other tools can read it too.
2. **lilcaddie reads it with a strict reader of its own.** What the reader
   cannot understand is refused, never skipped.
3. **It counts only as a person approved it**, by its hash, as a binding or a
   rule pack does today.
4. **The theme's CSS is written by lilcaddie from that file**, never by hand.
5. **A new gate, `design`, judges all of this.** The two flows and the
   rule packs use the same functions behind it.

| Piece             | What a person gets                                                                                   | Needs                   |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ----------------------- |
| `site-theme` flow | Two or three directions to choose from, then an approved theme applied to the site                   | The reader and the gate |
| Design rule packs | Runs that change a screen are held to rules cited from WCAG 2.2, and to the theme where there is one | The reader and the gate |
| `web-design` flow | Pages designed in the approved theme: content first, layouts to choose from, then built and checked  | An approved theme       |

## Why not Google's own checker

The format is good and is kept. The checker (`@google/design.md` 0.5.0) is
not enough to gate on, because these files pass it:

- **Malformed YAML, or a section defined twice.** It gives one warning, an
  empty design and exit code 0.
- **A colour that refers to a colour that does not exist**, unless a
  component uses it.
- **A component colour that is not a colour.** The contrast check is then
  skipped as well.
- **A corner size with no unit**, such as `none: 0`, which is dropped.
- **Text that is too faint to read**, which is only a warning.

Reading its findings in place of its exit code would catch the first and the
last. The other three leave no finding to read. A project may still run the
tool as a second opinion, as a command of its own. Nothing here depends on it.

## The file

A shortened example, written to follow Google's format as well as ours. Their
tool has not been run on it.

```markdown
---
name: Harbour
colors:
  light:
    primary: '#1F4FD8'
    on-primary: '#FFFFFF'
    surface: '#FFFFFF'
    on-surface: '#1B1F27'
  dark:
    primary: '#9DB7FF'
    on-primary: '#0B1B4D'
    surface: '#11141A'
    on-surface: '#E9ECF2'
typography:
  body-md:
    fontFamily: Public Sans, sans-serif
    fontSize: 16px
    lineHeight: 1.6
rounded:
  none: 0px
  md: 8px
spacing:
  md: 16px
components:
  button-primary:
    backgroundColor: '{colors.light.primary}'
    textColor: '{colors.light.on-primary}'
    rounded: '{rounded.md}'
    padding: '{spacing.md}'
---

## Overview

Calm and plain. One accent colour, used only for what a person can act on.
```

**Light and dark.** The format lets colours be grouped under any name, and
gives the names no meaning. lilcaddie gives a meaning to two, `light` and
`dark`: both hold the same names, and a component that names a `light` colour
is checked in dark with the `dark` colour of the same name. A theme with no
such groups has one look. Google has an open pull request for another way to
write this (`google-labs-code/design.md#128`); if it lands, the reader learns
it then. Until then such a file is refused with a message that shows the
groups.

**The name.** Some flows already write a lower-case `design.md` under
`docs/features/<slug>/` (`packages/harness/scripts/flows/feature-specs.cjs:483`),
which is a system design. The theme is only ever the file at the root. A root
file spelled in another letter case is refused, because Windows and macOS
would take the two for one.

## The reader

A new folder, `packages/core/src/design/`. It is given text and returns a
design or a list of problems. It opens no file and starts no program.

| File           | Holds                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `design.ts`    | The types of a design that could be read, and every rule                                               |
| `blocks.ts`    | Finding the front matter and the fenced `yaml` blocks, with their line numbers                         |
| `yaml_tree.ts` | A block's YAML as names, values and lines                                                              |
| `values.ts`    | What each kind of value looks like                                                                     |
| `read.ts`      | `readDesign(text)`: the YAML, the values, the references                                               |
| `colour.ts`    | Reading a colour, and the contrast between two                                                         |
| `judge.ts`     | `judgeDesign(design)`: the rules on a design that could be read                                        |
| `check.ts`     | The two together, for a text or a file                                                                 |
| `css.ts`       | `themeCss(design, format)`: the theme file's text, with `css_names.ts` and `tailwind.ts` for the names |
| `build.ts`     | Writing that file                                                                                      |
| `gate.ts`      | Step 3: `designGate`, the stages below                                                                 |

### What it refuses

Every problem has a rule name, a line and a sentence saying what to do. There
is no "warning" that fails nothing and is then missed: a finding is a
**problem**, which fails, or a **note**, which is shown and never fails.

| Rule                  | A problem when                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `design/unreadable`   | The YAML does not parse, there is none, or the file is over 256 KB                                                             |
| `design/twice`        | A key, or a level-2 heading, is there twice, or two names would be one in CSS                                                  |
| `design/yaml-feature` | It uses an anchor, an alias, a tag or a merge key. A theme needs none, and each hides what a value really is                   |
| `design/reference`    | A reference names nothing, leads back to itself, or gives the wrong kind of value, such as a spacing where a colour belongs    |
| `design/value`        | A value is not what its place needs: not a colour, a size without a unit or in one other than `px`, `em` or `rem`              |
| `design/modes`        | `light` and `dark` do not hold the same names                                                                                  |
| `design/minimum`      | There is no `primary`, `surface` or `on-surface` colour, or no typography                                                      |
| `design/contrast`     | Text on its background misses WCAG 2.2's 1.4.3 at level AA, in either mode                                                     |
| `design/tailwind`     | In the `tailwind` format only: a name that would change what a class of Tailwind means                                         |
| `design/see-through`  | A text or background colour being compared is translucent, so its contrast depends on what lies behind it and cannot be judged |

Notes: a property or a top-level key the format does not list, with the name
it may have been meant to be; a colour no component uses; sections out of the
format's order; and a component or an `on-<name>` colour with nothing to
compare its text with, so that an unchecked contrast is never silent.

**Colours.** Hex, `rgb()`, `hsl()` and `oklch()`. Anything else is refused
with those four named, `color-mix()` and colour names included. The text the
person wrote is what goes into the CSS; it is converted only to work out
contrast. A colour outside what an ordinary screen shows is brought into that
range first, and a note says so.

**Contrast.** Two kinds of pair are checked: a component's `textColor` on its
`backgroundColor`, and `on-<name>` on `<name>`. The least allowed is 4.5 to 1.
It is 3 to 1 where the component's typography is large as WCAG means it: 24px,
or 18.66px at weight 700 or more. A size in `rem` is read as 16px each; one in
`em` cannot be told, so 4.5 applies.

### The dependency

lilcaddie has no YAML reader, and writing one is a poor idea: the ways YAML
goes wrong are the reason for this design. The proposal is **`yaml` 2.9.1**,
bundled into the built files as the other libraries are
(`apps/cli/scripts/bundle.mjs:65`), so a person installs nothing more.

| What                  | Evidence, read on 2026-12-31                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Use                   | 288 million downloads in the week to 2026-12-30; 1,728 stars                                                           |
| Licence               | ISC                                                                                                                    |
| What it brings        | No dependencies, no install scripts                                                                                    |
| Age of the release    | 2026-09-11, far past the seven-day wait                                                                                |
| Known vulnerabilities | Two, both fixed before 2.9.1: a crash (GHSA-f9xv-q969-pqx4) and a stack overflow on deep nesting (GHSA-48c2-rrv3-qjmp) |
| What it does for us   | Refuses a duplicate key unless told otherwise, and says at which line and column an error is                           |
| Against it            | One maintainer; the registry shows no provenance record                                                                |

`js-yaml` is used more (362 million downloads, 6,644 stars). It gives plain
values with no positions, so a problem found later, such as a broken
reference, could not name its line. That is why it is not the proposal.

**The owner said yes on 2026-12-31** (rule N5). Bundling it, with the reader,
made `lilcaddie.js` 0.32 MB larger (4.57 to 4.89 MB) and `lilcaddie-mcp.js`
0.28 MB larger (2.92 to 3.20 MB).

## The approval

`standards approve` already records that a person approved a file exactly as
it stands, by hash, and a changed file needs approving again
(`packages/core/src/engine/standards.ts:389`). `DESIGN.md` becomes a fourth
file it takes, beside the profile, bindings and packs. This adds one entry to
the document kinds (`packages/core/src/store/schema.ts:386`). The `events`
table does not change.

**One act, not two.** The `bind` flow has a person type two commands at its
approval: one for the file, one for the run. Here, approving a run that waits
at a phase with a `design` gate also approves `DESIGN.md`, in one
transaction, as it was shown. So the dashboard's Approve button is enough,
from a phone too. The page sends the hash of the file it showed, and any other
hash refuses the approval. The page already does this for held decisions
(`packages/viewer/src/api.ts:94`), and approving a run already settles those in
the same transaction (`packages/core/src/engine/records.ts:426`).

**What the person sees.** The run's page draws the theme from the file: each
colour in both modes with its contrast, the type sizes, the spacing and
corners, and the components. lilcaddie draws it, not the agent, so it cannot
look better than the file. A font the browser does not have is shown in a
fallback, and the page says so.

**Only where it was shown.** An approval that did not carry the file's hash,
from a terminal or a signed approval page, approves the run and not the theme.
The gate then still fails and says what is missing. In a terminal a person
types `lilcaddie standards approve DESIGN.md --reason "…"` first, as they do
for a binding today.

## The CSS

`lilcaddie design build` writes the theme file. The path and the format
(`css` or `tailwind`) are a new `design` setting in `.lilcaddie/config.json`.
The first line of the file says it is written from `DESIGN.md` and is not to
be edited.

- **`css`**: custom properties on `:root`, then the dark values twice: for a
  person whose system is dark, and for a page that sets `data-theme`. This is
  the shape lilcaddie's own pages use (`packages/shared/src/theme.ts:82`).
- **`tailwind`**: the same, with the light values in Tailwind v4's `@theme`,
  so its classes use them and dark follows on its own.

The same design always gives the same text. That is how the gate tells that
nobody edited the file: it builds it again and compares.

What step 2 settled by trying it in Tailwind 4.3.5:

- **Spacings called `sm`, `md` and so on are kept.** They do change `w-sm`,
  `min-w-sm`, `max-w-sm` and `basis-sm`, and refusing them would refuse the
  names the format itself recommends. The theme file instead gives Tailwind its
  own width under the name it looks at first (`--max-width-sm`). `inline-sm`
  and its `min-` and `max-` have no such name, and follow the spacing.
- **Other names that change a class are refused** (`design/tailwind`), such as
  a spacing called `full` or a colour called `base`. A test tries every class
  Tailwind has, so the list is Tailwind's and not a guess.
- **Components are not written.** The CSS holds the tokens; which of them a
  button uses is for the button's code.

## The gate

A gate type of its own, `design`, beside `standards`
(`packages/core/src/loop/definition.ts:308`). A script in a flow's `gates/`
folder would not do: those scripts have no dependencies, and this needs the
YAML reader and the record of approvals.

| Stage      | Passes when                                                                         |
| ---------- | ----------------------------------------------------------------------------------- |
| `valid`    | The file named can be read and has no problem                                       |
| `approved` | `valid`, and a person approved `DESIGN.md` as it stands                             |
| `applied`  | `approved`, and the theme file is what `DESIGN.md` builds                           |
| `used`     | `applied`, and the files this run changed set no colour or font family of their own |

`used` looks at the run's changes only, so a site with years of loose colours
can take a theme up without repairing everything first. A value that has to
stay, such as another company's logo colour, is waived by a person, as other
findings are.

The gate takes `requireSetup: false`, as the `standards` gate does. A project
with no `DESIGN.md` then passes, and the message says that nothing was judged.
A project whose approved `DESIGN.md` has been deleted fails.

An agent can ask before it is judged: `lilcaddie design check`, and an MCP
tool `design_check`, give the same answer.

## 1. The `site-theme` flow

| Phase        | What happens                                                                                           | Gate                                               |
| ------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `survey`     | List the colours, sizes, fonts and components the site uses now, and any brand material the person has | Evidence; no file changed                          |
| `brief`      | Ask the person who the site is for, how it should feel, what it must not look like, and what is fixed  | `brief.md` complete                                |
| `directions` | Write two or three themes that differ in kind, not in shade, each as a `DESIGN.md` in the run's folder | `design` `valid` on each                           |
| `choose`     | **The person picks one**, or asks for changes                                                          | Approval, with the choice recorded                 |
| `write`      | Write the chosen one out in full at the root: every token, both modes, the components, the reasons     | `design` `valid`                                   |
| `approve`    | **The person approves the theme**                                                                      | Approval, then `design` `approved`                 |
| `apply`      | Build the CSS, and put the site's shared parts on it                                                   | `design` `used`; the project's tests               |
| `check`      | Pictures of the main pages in both modes, held to the visual review's rules; the accessibility tool    | The `visual-check` and `accessibility-check` gates |
| `ship`       | **The person approves the change**                                                                     | Approval                                           |

A direction is judged by the same gate as the final file, so nobody is asked
to choose one that cannot be read.

**Choosing.** A held decision can already list options, and a person can
answer it with one: `lilcaddie approve <decision> --choose "<answer>"`. The
dashboard cannot yet: its Approve button sends no choice
(`packages/viewer/src/act.ts:99`). Step 4 adds a button for each option, with
the theme or the picture beside it. Both flows need it.

## 2. The design rule packs

Two packs in the library, each pulled in by a new capability tag. `screens`
comes with `has-screens` and holds the rules cited from WCAG. `site-theme`
comes with `has-theme` and holds the rules about `DESIGN.md`. They are apart so
that a project with screens and no theme is not failed for the theme it never
took up. A project where a person approved a `DESIGN.md` must list
`has-theme`: leaving the tag out is a problem, not a way round.

They need a `design` domain beside security, architecture and business
(`packages/core/src/standards/schema.ts:16`) and in the kinds a library pack
may have (`:361`).

They also need one new kind of check, `design`, which asks one of the questions
of the gate above. It runs no program, so the library may hold it.

| Control                    | Pack         | Check                                                      | Cites (WCAG 2.2)             |
| -------------------------- | ------------ | ---------------------------------------------------------- | ---------------------------- |
| `design.theme-approved`    | `site-theme` | `design`: a person approved `DESIGN.md` as it stands       | lilcaddie's own              |
| `design.theme-applied`     | `site-theme` | `design`: the theme file is what it builds                 | lilcaddie's own              |
| `design.values-from-theme` | `site-theme` | `design`: changed files set no colour or font of their own | lilcaddie's own              |
| `design.text-contrast`     | `site-theme` | `design`: the theme's pairs, in both modes                 | 1.4.3 Contrast (AA)          |
| `design.page-language`     | `screens`    | `grep`: every `<html>` has a `lang`                        | 3.1.1 Language of Page (A)   |
| `design.zoom-allowed`      | `screens`    | `grep`: no viewport setting stops zooming                  | 1.4.4 Resize Text (AA)       |
| `design.focus-order`       | `screens`    | `grep`: no `tabindex` above 0                              | 2.4.3 Focus Order (A)        |
| `design.image-text`        | `screens`    | `concept`: how this framework gives an image its text      | 1.1.1 Non-text Content (A)   |
| `design.focus-visible`     | `screens`    | `concept`: how this project shows focus                    | 2.4.7 Focus Visible (AA)     |
| `design.real-controls`     | `screens`    | `concept`: what is clicked is a button or a link           | 2.1.1 Keyboard (A)           |
| `design.motion-reduced`    | `screens`    | `concept`: movement stops for a person who asks for less   | 2.3.3 (AAA, above our level) |

The last four are concepts because a fixed pattern would be wrong too often.
`outline: none` is a fault in one project and correct in another that draws
its own focus ring. A binding says how it is done here, proves its check on
good and bad samples, and is approved by a person
(`packages/core/src/standards/README.md`).

**What this costs an existing project.** One that uses rule packs and has
screens starts to fail its next run until its specification lists
`has-screens` and its binding covers four more concepts. A run already begun
keeps the library it started with. The release notes have to say this.

Sizes, reflow and target size are not in the packs, because source text does
not show them. The accessibility and picture checks of the flows look at them
on the running page.

## 3. The `web-design` flow

It designs and builds pages: a landing page, a pricing page, a section of a
site. It begins only with an approved theme. Without one its first gate fails
and says to run `site-theme`.

| Phase     | What happens                                                                                                                     | Gate                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `brief`   | For each page: who comes to it, the one thing they should be able to do, and what must be on it                                  | `design` `approved`; `brief.md` complete                    |
| `content` | The real words and their order, with no layout. Missing facts are asked for, never made up                                       | `content.md` complete                                       |
| `layouts` | Two layouts for each main page, as plain HTML using only the theme, with pictures at 320, 768 and 1280 pixels wide in both modes | Pictures exist; `design` check that they use only the theme |
| `choose`  | **The person picks a layout** from the pictures                                                                                  | Approval, with the choice recorded                          |
| `build`   | Build the chosen layout in the project's own framework and components                                                            | `design` `used`; the project's tests                        |
| `check`   | Every page at each width in both modes; the keyboard; the accessibility tool                                                     | The `visual-check` and `accessibility-check` gates          |
| `review`  | Someone who did not build it holds the pages to the brief and the visual review's rules                                          | Findings answered                                           |
| `ship`    | **The person approves the change**                                                                                               | Approval                                                    |

**Where it ends.** A page that needs a server, stored data or a sign-in is a
feature. `web-design` hands over the chosen layout, and the `feature` flow
builds it.

**What the `feature` flow gains.** Its build phase reads `DESIGN.md` where
there is one, and its verify phase gets the `used` stage with
`requireSetup: false`. Work with no screen, or no theme, is not affected.

## Later: the page as it is drawn

Everything above judges files. A page can still look wrong because a style
from elsewhere wins. The next step would be a small script that the project's
own browser test runs on the page, listing the colours, fonts and corners
really used, and a gate that compares the list with the theme. The project's
command would write that list, so the gate would say that it rests on it. It
comes last because it needs a browser test, which many projects do not have.

## What this does not prove

- **That a theme is good.** It proves that it can be read, that its listed
  pairs have enough contrast, and that a person agreed to it. Taste is the
  person's.
- **That a page is accessible.** The rules catch some known faults. The
  accessibility tool and the keyboard check catch more. None of them stands
  for a person who uses a screen reader.
- **That two colours never meet badly.** Only named pairs are checked: text on
  a photograph, or two colours nobody listed together, is not.
- **That nothing slips past `used`.** It reads source text. A colour put
  together by code while the page runs is not seen.

## Order of work

Each step is a pull request of its own, and is useful without the next.

1. **The reader** and `lilcaddie design check`. Built. Its MCP tool,
   `design_check`, is not, and comes with the gate that makes use of it.
2. **The CSS**, `lilcaddie design build`. Built.
3. **The gate and the approval**, with the theme drawn on the run's page.
4. **The `site-theme` flow**, and choosing an option on the dashboard. The
   first thing a person can use from start to finish.
5. **The design rule packs.**
6. **The `web-design` flow**, and the `feature` flow's two additions.
7. **The page as it is drawn**, if the first six prove useful.

The reader's tests hold every file that Google's checker lets through and this
design says is refused. Google's own example files are read once by hand in a
scratch folder: each one refused is listed with the reason, so that strictness
is a choice and not an accident.

### Google's example files, read by step 1

At `326ec860`, all three examples are refused as they stand.

| File                | Refused for                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `atmospheric-glass` | A `transparent` background, a padding of two sizes (`0 24px`), and, once those are put right, white text on see-through white in four components |
| `paws-and-paths`    | A `transparent` background. With that line gone it passes                                                                                        |
| `totality-festival` | A `transparent` background. With that line gone it passes                                                                                        |

The fourth file, the fixture `DESIGN-test.md` of their tests, passes.
`transparent` is refused because it is a colour name and no colour: the message
says to leave the line out. It is the one refusal a person who starts from a
Google file will meet first, so it is the first to look at again if the
strictness turns out to be in the way.

## To settle while building

- **Two signed records in one approval.** Approving a run and approving a file
  are separate signed events today. Whether one signature may cover both has
  to be read from `packages/core/src/engine/signing.ts` before step 3.
- **The Clubhouse record.** The document kinds gain an entry. Step 3 checks
  that the server takes a run that has it.

## Questions for the owner

1. **Is one approval enough** for the run and its theme together, as proposed?
   The other way is two, as the `bind` flow has.
2. **Is WCAG 2.2 level AA the fixed floor**, as proposed, with a person's
   waiver as the only way under it? The other way is a level each project sets.
