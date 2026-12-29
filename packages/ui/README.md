# @lilcaddie/ui

**The components lilcaddie's two web pages are built from**: the dashboard
([`packages/viewer`](../viewer/README.md)) and the Clubhouse page
([`apps/clubhouse-web`](../../apps/clubhouse-web/README.md)). One copy, so the two look and
behave the same. It is private: both pages bundle it.

## What is in it

| Files                                                                | Hold                                                                                           |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `button.tsx`, `input.tsx`, `textarea.tsx`, `select.tsx`, `label.tsx` | The controls of a form                                                                         |
| `badge.tsx`, `state_icon.tsx`, `icon.ts`                             | A state or a count, in a word and a tone, never by colour alone                                |
| `card.tsx`, `table.tsx`, `tabs.tsx`                                  | The surfaces, and a table that scrolls inside itself                                           |
| `dialog.tsx`, `sheet.tsx`, `menu.tsx`                                | What opens over a page: a dialog, one at the side, a menu                                      |
| `layout.tsx`                                                         | A page's frame: its header, sections, lists of rows, empty states, notices, search and filters |
| `nav.tsx`                                                            | A link in the column at the side, and one in the bar along the bottom of a narrow window       |
| `command_line.tsx`                                                   | A command to run at a terminal, with a button that copies it                                   |
| `theme.css`, `styles.css`                                            | The theme's colour names for Tailwind; what a page's own stylesheet imports                    |

`index.ts` exports all of them, and `CSPProvider`, with which a page keeps Base
UI from writing style elements that a strict content security policy refuses.

## Using it

A page's stylesheet imports `@lilcaddie/ui/styles.css`, which also has Tailwind
read the classes used here. A page takes its controls from `@lilcaddie/ui`, never from
`@base-ui/react`, and makes none of its own. The packages it needs of the page are
`react`, `react-dom` and `tailwindcss`.

## Adding a component

Most are [shadcn/ui](https://ui.shadcn.com)'s, in its Base UI edition, on
[Base UI](https://base-ui.com), styled with Tailwind CSS. shadcn/ui is not a
package: its source is copied. Copy a component from
https://ui.shadcn.com/docs/components, port it by hand to this repository's rules
(named function exports, read-only props, variant lists as `as const` tuples,
`cx` for class names), and export it from `index.ts`. The shadcn command-line
tool is not used: what it writes does not pass this repository's lint.

shadcn/ui is under the MIT licence; its text is in
`src/LICENSE-shadcn-ui.txt`, which each page's build puts beside the page. Base
UI is under the MIT licence too, and [Lucide](https://lucide.dev), whose icons
are in `lucide-react`, under the ISC licence. None asks for more than keeping
its notice.

## The theme

They are drawn in lilcaddie's theme, not shadcn/ui's. `src/theme.css`
gives shadcn/ui's colour names (`bg-background`, `text-foreground`,
`bg-card`, `text-muted-foreground`, `bg-primary`, `border-border`,
`text-destructive`, `ring-ring` …) a value made from lilcaddie's palette, so
nothing in it is a colour of its own, and light and dark both follow. Two
things differ from shadcn/ui's own list. Its `accent` name is not defined,
because `accent` is already the palette's brand colour here. And a few names
are lilcaddie's own: the palette's (`bg-paper`, `text-proceed`,
`text-caution`, `bg-rule`, `text-unlit` …) and a stronger shade of five of
them for text on a tint (`text-accent-strong`, `text-proceed-strong`,
`text-caution-strong`, `text-danger-strong`, `text-soft-strong`), and
`text-icon` for an icon at rest, since `text-unlit` is too faint for anything
a person has to make out. `src/contrast.test.tsx` holds field edges, icons,
buttons and the line that marks the focus of a button or field to WCAG's minimum
contrast in both themes. A page
uses only these names: never a hex value, never one of Tailwind's stock
palettes.

The values come from `@lilcaddie/shared/theme`, which each page's bundle script
writes into its stylesheet. To change a colour, change it there.

## Text sizes

`src/styles.css` sets the size of a page's text, for both pages, as a share of the
size the browser is set to: 100%, at every width. In a browser nobody changed that
is 16 pixels, and running text (`text-sm`) is as large. No text is under 11.

**Set the size of text by one of the named sizes (`text-xs`, `text-sm`,
`text-md` …, in `src/theme.css`) or in `rem`, never in pixels.** Both follow that
share, so a person who sets larger text gets it everywhere.

These tests fail where a class in a component sets text in pixels: `text-[…]` with a
size in pixels anywhere in it, as in `text-[12px]` and `text-[calc(12px+1rem)]`, or a
property written out, as in `[font-size:12px]`, `[font:…]` and `[--text-xs:12px]`. All three search with `classesInPixels` of `packages/testing/src/text_sizes.ts`,
each in the components of its own package:

- `src/text_sizes.test.ts`, for the components here;
- `apps/clubhouse-web/src/app/text_sizes.test.ts`, for the Clubhouse page;
- `packages/viewer/src/web/app_css.test.ts`, for the dashboard.

The dashboard's test also reads the style sheets of the dashboard and of this
package, with `stylesInPixels` of the same file. It fails where one sets `font`,
`font-size`, a named size such as `--text-xs`, or `--spacing` in pixels. The space
between letters (`--text-…--letter-spacing`) may be in pixels.

No test reads the Clubhouse page's own style sheet, `src/app.css`, or a size
given in a `style` attribute.
