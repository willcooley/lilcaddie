# Clubhouse in the viewer's look — research

## Question

How should an Angular 22 page with Angular Material take on the look of a
React page built from Tailwind 4, shadcn/ui on Base UI, and lucide icons, so
that colours, type, controls and icons match, under a content security
policy that forbids inline styles and `data:` images?

## Options

- **OPT-1** No new outside dependency.
  - Write the viewer's tokens and element styles in Clubhouse's own SCSS:
    radii, shadows, text scale, button, badge, card, table, dialog and input
    classes.
  - Keep Angular Material and restyle it through its token overrides.
  - Take the colours from `@lilcaddie/shared`'s `themeStylesheet()` at build
    time, a workspace package.
  - Write the dozen lucide icons the page needs as inline SVG in one Angular
    component, with lucide's ISC licence beside it.
- **OPT-2** Tailwind CSS 4 in the Angular build, through `@tailwindcss/postcss`
  as Angular's guide describes. Copy the viewer's `theme.css` tokens and use
  the same utility classes in Clubhouse's templates.
- **OPT-3** `@ng-icons/lucide` with `@ng-icons/core`, for the icons as Angular
  components.
- **OPT-4** `lucide-angular`, lucide's own Angular package, for the icons.
- **OPT-5** spartan/ui (`@spartan-ng/brain` and its copied "helm" styles), a
  port of shadcn/ui to Angular, in place of Angular Material.
- **OPT-6** `lucide-static`, lucide's SVG files, as a development dependency
  from which the build copies the icons' SVG.

## Comparison

| Option | Weekly downloads              | Stars                      | Last release       | Licence           | Fits our code?                                                                                                                                                                                                    | Cost of leaving later                               |
| ------ | ----------------------------- | -------------------------- | ------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| OPT-1  | n/a                           | n/a                        | n/a                | n/a (lucide: ISC) | yes: no dependency; SCSS is how the page is styled today; Material keeps the menus' and dialog's roles and focus, which the tests hold; the colours stay in one place                                             | low: one stylesheet and one icon component          |
| OPT-2  | 201,148,445 (`tailwindcss`)   | 99,225                     | 4.3.5, 2026-12-09  | MIT               | partly: `tailwindcss` 4.3.5 is already in the lockfile for the viewer, but `@tailwindcss/postcss` is not; it would sit beside Material's own token system, so two styling systems would meet on the same elements | high: utility classes spread through every template |
| OPT-3  | 206,508 (`@ng-icons/lucide`)  | 612                        | 36.2.0, 2026-12-01 | ISC; core MIT     | yes: peer `@angular/core >=22.0.0`                                                                                                                                                                                | low: one icon element per use                       |
| OPT-4  | 136,594                       | 26,641 (lucide repository) | 1.0.0, 2026-03-23  | ISC               | no: its peer range is `@angular/core 13.x - 21.x`, and Clubhouse is on 22                                                                                                                                         | low                                                 |
| OPT-5  | 168,714 (`@spartan-ng/brain`) | 3,028                      | 1.11.3, 2026-12-07 | MIT               | partly: peers need Tailwind 4, `tw-animate-css` and `luxon`; replacing Material's menu and dialog redoes what the redesign built and tested (menus inside `main`, the alert dialog's focus)                       | high: every control                                 |
| OPT-6  | 2,622,289                     | 26,641 (lucide repository) | 1.94.0, 2026-12-17 | ISC               | yes, at build time only; still a new package for a dozen icons                                                                                                                                                    | low                                                 |

## Recommendation

OPT-1. It matches the viewer exactly, because the styles copy the viewer's
own class values into one SCSS file, and it adds no third-party package.

- **Colours.** They come from `packages/shared`, the one place they are
  written, as the viewer takes them.
- **Behaviour.** It keeps Angular Material's menus and dialog, whose roles,
  focus handling and placement inside `main` the page's tests already hold.
- **Icons.** About a dozen are needed, and copying their SVG under lucide's
  ISC licence costs less than a package and its updates.

What would change this recommendation:

- If restyling Material's menu, dialog and form fields through their
  overrides cannot reach the viewer's look, OPT-5's headless parts would be
  worth the dependency.
- If the owner wants Clubhouse's templates written in the viewer's Tailwind
  classes, so that a future change to the viewer carries over by copying,
  OPT-2 is the way.
- If the page comes to need many more icons, OPT-3 is the widely used
  Angular wrapper that supports Angular 22.

Not found: whether `@ng-icons/lucide`'s icon set is the same lucide release
as the viewer's `lucide-react` 1.83.0. Not tried: Material's token overrides
for the menu's focus, which the build will show.

## Sources

Read 2026-12-20:

- https://api.npmjs.org/downloads/point/last-week/tailwindcss — downloads.
- https://api.npmjs.org/downloads/point/last-week/@tailwindcss/postcss —
  downloads (62,548,571).
- https://api.npmjs.org/downloads/point/last-week/@ng-icons/lucide —
  downloads.
- https://api.npmjs.org/downloads/point/last-week/lucide-angular —
  downloads.
- https://api.npmjs.org/downloads/point/last-week/@spartan-ng/brain —
  downloads.
- https://api.npmjs.org/downloads/point/last-week/lucide-static — downloads.
- https://registry.npmjs.org/tailwindcss — version, licence, repository,
  last change.
- https://registry.npmjs.org/@ng-icons/lucide — version, licence, peer
  `@ng-icons/core ^36.2.0`.
- https://registry.npmjs.org/@ng-icons/core — licence, peer
  `@angular/core >=22.0.0`.
- https://registry.npmjs.org/lucide-angular — releases (last 1.0.0 on
  2026-03-23), peer `@angular/core 13.x - 21.x`, repository
  lucide-icons/lucide.
- https://registry.npmjs.org/@spartan-ng/brain — version, peers (Tailwind 4,
  `tw-animate-css`, `luxon`, Angular 21 to 22).
- https://registry.npmjs.org/lucide-static — version, licence.
- https://api.github.com/repos/tailwindlabs/tailwindcss — 99,225 stars, last
  push 2026-12-09.
- https://api.github.com/repos/lucide-icons/lucide — 26,641 stars, last push
  2026-12-20.
- https://api.github.com/repos/ng-icons/ng-icons — 612 stars, last push
  2026-12-01.
- https://api.github.com/repos/spartan-ng/spartan — 3,028 stars, last push
  2026-12-07.
- https://api.github.com/repos/angular/components — 25,053 stars, last push
  2026-12-20; `@angular/material` 22.3.4, 3,520,137 weekly downloads.
- https://angular.dev/guide/tailwind — Angular's guide to Tailwind through
  `@tailwindcss/postcss` (answered 200).
- https://lucide.dev/license — lucide's ISC licence (answered 200).
