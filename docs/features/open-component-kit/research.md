# A component kit with no strings attached — research

## Question

The owner has chosen shadcn/ui and Lucide. shadcn/ui is copied source, not a
package, and it is published for two primitive libraries: which one should
the dashboard's copy sit on, and which packages does that bring in?

## Options

- **OPT-1** No new dependency. Keep `react-aria-components`, which the
  dashboard already has, and write the controls and the icons by hand in
  lilcaddie's own styles, with nothing copied from any kit.
- **OPT-2** shadcn/ui's Base UI edition (the style it calls `base-nova`),
  copied into `src/web/ui/` on `@base-ui/react`, with `lucide-react` for
  icons and `class-variance-authority` for variants.
- **OPT-3** shadcn/ui's Radix edition, copied in on the `radix-ui` package,
  with the same `lucide-react` and `class-variance-authority`.

Helper packages that OPT-2 and OPT-3 can take or leave, each looked up
below: `cn` (shadcn's class-merging helper), `tw-animate-css` (enter and
exit animations), and the `shadcn` package itself (only for the stylesheet
`shadcn/tailwind.css`).

## Comparison

| Option                               | Weekly downloads | Stars                                          | Last release                                                                                         | Licence    | Fits our code?                                                                                                                                                                                                                       | Cost of leaving later                    |
| ------------------------------------ | ---------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| OPT-1 `react-aria-components` (kept) | 8.7 million      | 16,111 (adobe/react-spectrum)                  | 1.23.0, 2026-12-02                                                                                   | Apache-2.0 | yes: already there, and the table, tabs and dialogs keep their behaviour. But the controls would be hand-written, which the owner's rule for the dashboard forbids, and it is not the kit the owner chose                            | none                                     |
| OPT-2 `@base-ui/react`               | 32.8 million     | 11,582 (mui/base-ui); shadcn/ui itself 130,034 | 1.9.0, 2026-10-09                                                                                    | MIT        | yes: it is what shadcn/ui's documents and new components default to since July 2026; dialogs take `open`/`onOpenChange`, which matches how pages open them by state; 5 dependencies; its date pickers' `date-fns` peers are optional | low: the pages import only `ui/index.ts` |
| OPT-3 `radix-ui`                     | 29.7 million     | 19,806 (radix-ui/primitives)                   | 1.8.2, 2026-12-04 (1.8.1 on 2026-10-12 is the newest old enough for this workspace's seven-day rule) | MIT        | yes: still fully supported by shadcn/ui, and the longer-proven of the two; 55 dependencies in the one package; shadcn/ui now recommends Base UI for new work                                                                         | low: same door                           |

The packages either shadcn/ui option brings:

| Package                    | Weekly downloads | Stars   | Last release                                                                            | Licence    | Note                                                                                                                                                                                                         |
| -------------------------- | ---------------- | ------- | --------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lucide-react`             | 145.5 million    | 26,302  | 1.88.0, 2026-12-05; 1.83.0 (2026-11-28) is the newest old enough for the seven-day rule | ISC        | no dependencies; released almost daily                                                                                                                                                                       |
| `class-variance-authority` | 89.0 million     | 6,922   | 0.7.1, 2024-11-26                                                                       | Apache-2.0 | one dependency (`clsx`); no release in two years, but its repository was pushed to on 2026-12-03; still a 0.x version                                                                                        |
| `cn`                       | 27.2 million     | 1,816   | 0.5.2, 2026-11-02                                                                       | MIT        | shadcn's own; the name was first published in 2013 and now points at github.com/shadcn-ui/cn; a 0.x version. The dashboard already has the same thing in `ui/cx.ts` on `tailwind-merge`, so it is not needed |
| `tw-animate-css`           | 52.3 million     | 824     | 1.4.0, 2025-09-24                                                                       | MIT        | one maintainer, last pushed 2026-02-28. The dashboard already has `tailwindcss-animate`, which gives the same `animate-in`/`fade-in`/`zoom-in-95` classes shadcn/ui's source uses, so it is not needed       |
| `shadcn`                   | 18.6 million     | 130,034 | 4.24.1, 2026-12-04                                                                      | MIT        | 32 dependencies; it is the command-line tool. Needed only if the stylesheet `shadcn/tailwind.css` is imported; the copied components do not import it                                                        |

What the source looks like, read from shadcn/ui's registry today: `button`,
`badge`, `tabs` and `dialog` in the Base UI edition each import one
primitive from `@base-ui/react/<name>`, `cva` from
`class-variance-authority`, and `cn`; `table`, `input`, `native-select` and
`label` exist in the same edition. They are written as plain function
components that end in one `export { … }` list, use double quotes and no
`readonly`, and are coloured with shadcn/ui's own token names
(`bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`,
`ring-ring` …), which its install guide defines as CSS variables in the
project's stylesheet. `dialog` imports an icon placeholder from shadcn's own
site code, which the command-line tool swaps for a `lucide-react` icon on
install; copied by hand, that swap is made by hand.

Two things the dashboard has today that shadcn/ui's `table` does not: it is
a plain HTML table, so there is no arrow-key movement between rows and
cells; and its tabs switch on focus by default where today's switch on
Enter or Space (Base UI's tabs take `activateOnFocus` to choose).

## Recommendation

OPT-2: shadcn/ui's Base UI edition, with `@base-ui/react`, `lucide-react`
and `class-variance-authority`, and without `cn`, `tw-animate-css` or the
`shadcn` package, because the dashboard already has what those three give.
It is the edition shadcn/ui now builds first and recommends, the primitive
package is small and MIT, and it removes `react-aria-components`,
`tailwindcss-react-aria-components` and `@untitledui/icons` for three
packages in. OPT-1 leaves the dashboard with hand-written controls, against
the owner's standing rule and their choice. OPT-3 is sound and would be the
choice if Base UI's dialog, tabs or native table turned out not to meet an
acceptance criterion that Radix's does, or if the owner prefers the older
library; nothing read today points that way.

What would change this recommendation: a failure of Base UI's dialog to trap
or return focus (AC-18, AC-20) when tried in the dashboard; the owner
declining a package; or a release of `@base-ui/react` that drops React 19.

Not found out: whether shadcn/ui's source passes this repository's lint and
type rules unchanged (it will not as published: it uses a grouped export and
mutable props, so it has to be ported as the present kit was); how much
larger or smaller the built page becomes; and whether the copied components
need any class that `tailwindcss-animate` lacks.

## Sources

- https://ui.shadcn.com/docs/installation/manual — the packages shadcn/ui
  asks for, its token names and stylesheet, the `base-nova` style name. Read
  on 2026-12-05.
- https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default — Base UI is
  the default since July 2026; Radix stays supported; no need to migrate.
  Read on 2026-12-05.
- https://ui.shadcn.com/r/styles/base-nova/button.json (and `badge`,
  `dialog`, `tabs`, `table`, `input`, `native-select`, `label` beside it) —
  the component source and what each imports. Read on 2026-12-05.
- https://raw.githubusercontent.com/shadcn-ui/ui/main/LICENSE.md — shadcn/ui
  is MIT, copyright 2023 shadcn. Read on 2026-12-05.
- https://registry.npmjs.org/@base-ui/react — version, release date,
  licence, repository, dependencies, optional peers. Read on 2026-12-05.
- https://registry.npmjs.org/radix-ui — the same for Radix. Read on
  2026-12-05.
- https://registry.npmjs.org/lucide-react — the same for Lucide. Read on
  2026-12-05.
- https://registry.npmjs.org/class-variance-authority — the same. Read on
  2026-12-05.
- https://registry.npmjs.org/cn — the same; first published 2013, now
  shadcn's. Read on 2026-12-05.
- https://registry.npmjs.org/tw-animate-css — the same. Read on 2026-12-05.
- https://registry.npmjs.org/shadcn — the same. Read on 2026-12-05.
- https://registry.npmjs.org/react-aria-components — the same. Read on
  2026-12-05.
- https://api.npmjs.org/downloads/point/last-week/lucide-react (and the same
  address for each package above) — weekly downloads, 2026-11-28 to
  2026-12-04. Read on 2026-12-05.
- https://api.github.com/repos/shadcn-ui/ui (and `mui/base-ui`,
  `radix-ui/primitives`, `adobe/react-spectrum`, `lucide-icons/lucide`,
  `joe-bell/cva`, `shadcn-ui/cn`, `Wombosvideo/tw-animate-css`) — stars,
  licence, last push, not archived. Read on 2026-12-05.
