# A component kit with no strings attached — architecture

## Approach

The kit stays where it is and stays the same kind of thing: copied source in
`packages/viewer/src/web/ui/`, ported to this repository's rules, reached by
the pages only through `ui/index.ts`. What changes is where the source comes
from (shadcn/ui's Base UI edition), what it stands on (`@base-ui/react` in
place of `react-aria-components`), where icons come from (`lucide-react`),
and the vocabulary of colour names in `theme.css` (shadcn/ui's, plus a few of
lilcaddie's own), each name still computed from the one palette in
`@lilcaddie/shared/theme`. The pages are then moved to the new props, icons
and names. Nothing in the server, the JSON it serves, or the page's logic
files changes.

## Components

- `packages/viewer/package.json`, `pnpm-lock.yaml` — three packages in,
  three out. Changed.
- `packages/viewer/scripts/bundle_web.mjs` — copies the new licence beside
  the built page. Changed.
- `packages/viewer/src/web/ui/LICENSE-shadcn-ui.txt` — shadcn/ui's MIT text.
  New. `LICENSE-untitled-ui.txt` — removed.
- `packages/viewer/src/web/theme.css` — the colour vocabulary. Changed.
- `packages/viewer/src/web/app.css` — one plugin line removed. Changed.
- `packages/viewer/src/web/ui/cx.ts` — `cx`, the class merger. Changed; it
  accepts every input today's `cx` accepts and returns the same string.
  `sortCx` goes: nothing outside the former kit calls it.
- `packages/viewer/src/web/ui/icon.ts` — `IconComponent`. Changed.
- `packages/viewer/src/web/ui/button.tsx` — `Button`, `BUTTON_VARIANTS`.
  Replaced. It is not a drop-in: its props are shadcn/ui's (`variant`,
  `size`, `onClick`, `disabled`, `render`), so every caller is changed in the
  same piece of work (U-4), and no caller outside `src/web/` exists.
- `packages/viewer/src/web/ui/badge.tsx` — `Badge`, `BADGE_VARIANTS`.
  Replaced; callers changed in U-4.
- `packages/viewer/src/web/ui/card.tsx` — `Card` and its parts. New.
- `packages/viewer/src/web/ui/dialog.tsx` — `Dialog` and its parts. New;
  replaces `modal.tsx`, removed.
- `packages/viewer/src/web/ui/input.tsx` — `Input`. Replaced.
- `packages/viewer/src/web/ui/label.tsx` — `Label`. New.
- `packages/viewer/src/web/ui/native_select.tsx` — `NativeSelect`,
  `NativeSelectOption`. New; replaces `select.tsx`, removed.
- `packages/viewer/src/web/ui/table.tsx` — the table parts and
  `TableRowHead`. Replaced.
- `packages/viewer/src/web/ui/tabs.tsx` — the tabs parts. Replaced.
- `packages/viewer/src/web/ui/index.ts` — the one door. Changed.
- `ui/empty_state.tsx`, `featured_icon.tsx`, `loading.tsx`, `nav.tsx`,
  `tooltip.tsx` — removed; no page uses them.
- The 28 page files in U-4 of the plan — changed.
- `packages/viewer/README.md` — changed.

## File placement

- `packages/viewer/src/web/ui/LICENSE-shadcn-ui.txt` — used by: the kit
  folder and the bundle script. Kind: document. Role: the licence of copied
  source. Copies: `packages/viewer/src/web/fonts/LICENSE-overpass.txt`, a
  licence beside what it covers.
- `packages/viewer/src/web/ui/card.tsx` — used by: the pages, through
  `ui/index.ts`. Kind: source. Role: a kit component. Copies:
  `packages/viewer/src/web/ui/badge.tsx`, beside it.
- `packages/viewer/src/web/ui/dialog.tsx` — used by: the pages, through
  `ui/index.ts`. Kind: source. Role: a kit component. Copies:
  `packages/viewer/src/web/ui/badge.tsx`, beside it.
- `packages/viewer/src/web/ui/label.tsx` — used by: the pages, through
  `ui/index.ts`. Kind: source. Role: a kit component. Copies:
  `packages/viewer/src/web/ui/input.tsx`, beside it.
- `packages/viewer/src/web/ui/native_select.tsx` — used by: the pages,
  through `ui/index.ts`. Kind: source. Role: a kit component. Copies:
  `packages/viewer/src/web/ui/empty_state.tsx` for its snake-case name, in
  the same folder.

## Data flow

1. `pnpm build` runs `scripts/bundle_web.mjs`. It writes the palette from
   `@lilcaddie/shared/theme` (`themeStylesheet()`) into the stylesheet's
   banner as the variables `--paper`, `--panel`, `--ink`, `--soft`, `--rule`,
   `--track`, `--accent`, `--proceed`, `--caution`, `--danger`, `--unlit`,
   for light and dark. No data arrives from outside the process here.
2. Tailwind compiles `app.css`, which imports `theme.css`. `theme.css` gives
   each colour name (`--color-background`, `--color-muted-foreground` …) a
   value made only of those variables, and Tailwind generates one class for
   each name a `.tsx` file under `src/web/` uses.
3. esbuild bundles `main.tsx`. A page imports a control from `ui/index.ts`
   and an icon from `lucide-react`; the control imports its primitive from
   `@base-ui/react`. Only files in `ui/` import `@base-ui/react` or
   `class-variance-authority`.
4. In the browser the page asks the viewer's server for its JSON exactly as
   today. The check of that data (`client.ts`, with the zod shapes in
   `src/api.ts`) and the check of who may act (`src/act.ts`, the key in
   `src/key.ts`) are untouched: no kit file reads data from outside the
   process, and none decides whether a caller may act.
5. A page renders its controls with the data. Sizes are bounded as today:
   tables render the rows the server already limits and pages; this work adds
   no loop over data of unbounded size.
6. When a person opens a dialog, the page sets its own state and passes
   `open` and `onOpenChange` to `Dialog`; Base UI moves focus into the
   dialog, keeps it there, closes on Escape, and returns focus to the control
   that had it.

Nothing here is stored, so no two callers can write the same record.

## Decisions

- **D-1** Use OPT-2: shadcn/ui's Base UI edition on `@base-ui/react` 1.9.0,
  with `lucide-react` 1.83.0 and `class-variance-authority` 0.7.1. Why: it is
  the edition shadcn/ui defaults to and recommends since July 2026, the
  primitive package is MIT with five dependencies, and the owner agreed to
  these three packages on 2026-12-05. Reversible: yes; only `ui/` imports
  the two libraries, and a revert restores the old ones.
- **D-2** Do not add `cn`, `tw-animate-css` or the `shadcn` package. Why:
  `ui/cx.ts` on `tailwind-merge` already merges classes, `tailwindcss-animate`
  already gives the animation classes the copied source uses, and the copied
  components do not import the `shadcn` package. Reversible: yes.
- **D-3** Replace the former kit's colour names with shadcn/ui's, defined
  from lilcaddie's palette, and move every page to them. Why: the copied
  source is written in shadcn/ui's names, and `primary` and `secondary` mean
  a surface in the former kit's vocabulary and the brand colour in
  shadcn/ui's, so the two cannot be defined at once; one vocabulary also
  keeps one source of truth per colour. Reversible: yes, by the same mapping
  backwards, at the cost of touching every page again.
- **D-4** Leave out shadcn/ui's `accent` and `accent-foreground` names. Why:
  `--accent` is already lilcaddie's brand colour in the palette, and
  `bg-accent` and `text-accent` mean that in the pages; the Base UI edition
  uses `muted` for hover, so nothing copied needs shadcn/ui's meaning.
  Reversible: yes.
- **D-5** Add a few names of lilcaddie's own beside shadcn/ui's, for shades
  it has no name for: `strong` shades of accent, proceed, caution, danger
  and soft for text on a tint, and the palette names already there
  (`unlit`, `soft`, `panel` …). Why: without them status text on a tinted
  badge would lose contrast, and AC-9 asks for the palette's colours, not
  shadcn/ui's stock ones. Reversible: yes.
- **D-6** Use shadcn/ui's plain HTML table, with one addition, `TableRowHead`
  (`th scope="row"`). Why: it is the kit's table; no table in the dashboard
  sorts, selects or has a control in a row, so the grid behaviour of today's
  table (arrow keys between cells) serves nothing a criterion asks for, and a
  plain table is what a screen reader reads best. Reversible: yes.
- **D-7** Port the copied source to the repository's rules by hand, as the
  former kit was: function declarations exported by name one at a time,
  `readonly` props in an `interface`, variant lists as `as const` tuples,
  single quotes, `.js` import paths, `cx` for `cn`. Why: lint, typecheck and
  `AGENTS.md` require it, and the shadcn command-line tool writes files that
  fail them. Reversible: yes.
- **D-8** Tabs switch on Enter or Space, not on focus (Base UI's default),
  as today. Why: a criterion asks that nothing a person could do changes, and
  a panel that loads on every arrow key would be a change. Reversible: yes,
  one prop.
- **D-9** Keep `tailwind-merge` and `tailwindcss-animate`, which are already
  dependencies. Why: both are used by the new kit exactly as by the old.
  Reversible: yes.

## Alternatives rejected

- OPT-1, no new dependency (keep `react-aria-components` and write the
  controls by hand): rejected because the owner chose shadcn/ui and Lucide,
  and their standing rule for the dashboard is controls from one recognised
  kit, not hand-written ones.
- OPT-3, shadcn/ui's Radix edition on `radix-ui`: rejected because shadcn/ui
  now builds and recommends the Base UI edition first, `radix-ui` brings 55
  dependencies to Base UI's five, and the owner chose Base UI when asked on
  2026-12-05. It stays the fallback if Base UI's dialog fails AC-18 or AC-20
  when tried.
