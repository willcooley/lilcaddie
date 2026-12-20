# Clubhouse page redesign — research

## Question

How should the page build its navigation bar, its account menu and the menu on each row, so that they work by keyboard and screen reader and run under the page's strict content security policy?

The server's new answers (projects for members, runs across checkouts) follow patterns already in the repository (`IN_A_PROJECT_OF_THEIRS`, `pageOf`) and need no outside package, so they are not the question here.

## Options

- **OPT-1** Build them from plain elements with what the repository already has: a `nav` landmark of links marked with `aria-current="page"`, and the menus as disclosure buttons (`aria-expanded`) that show and hide a list, closed by Escape. No new dependency.
- **OPT-2** Use Angular Material's menu (`MatMenu`, `matMenuTriggerFor`) from `@angular/material`, which the page already depends on, for the account menu and the row menus; links stay plain in the navigation bar.
- **OPT-3** Use the Angular CDK's menu (`cdkMenuTriggerFor`) from `@angular/cdk`, already installed as Material's dependency, and style it by hand.
- **OPT-4** Add `@angular/aria`, the Angular team's headless directives for WAI-ARIA patterns, as a new dependency.

## Comparison

| Option | Weekly downloads (12–18 Dec 2026) | Stars                      | Last release                         | Licence | Fits our code?                                                                                                                                                                                                                                               | Cost of leaving later                |
| ------ | --------------------------------- | -------------------------- | ------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| OPT-1  | n/a                               | n/a                        | n/a                                  | n/a     | yes for navigation: the APG builds site navigation this way. For menus of actions, focus handling and Escape are ours to write and test                                                                                                                      | none                                 |
| OPT-2  | 3,512,912                         | 25.1k (angular/components) | 22.3.4, 16 Dec 2026 (we have 22.3.2) | MIT     | yes: already a dependency; it sets `role="menu"` and `aria-haspopup="menu"` (read in the installed `fesm2022/menu.mjs`), and its overlay is the one `MatDialog` already uses under the page's policy. It is a menu of actions, so not for the navigation bar | low: two components                  |
| OPT-3  | 6,258,740                         | 25.1k (angular/components) | 22.3.4, 16 Dec 2026                  | MIT     | partly: installed, but unstyled, so it would sit apart from the Material look the rest of the page has                                                                                                                                                       | low                                  |
| OPT-4  | 283,517                           | 25.1k (angular/components) | 22.3.4, 16 Dec 2026                  | MIT     | partly: a new dependency, which needs the owner's agreement, used by far fewer projects, and unstyled                                                                                                                                                        | medium: a dependency others build on |

## Recommendation

OPT-1 for the navigation bar, and OPT-2 for the account menu and the row menus. The WAI-ARIA Authoring Practices build site navigation from links and disclosure buttons and say it should not use the `menu` role, which is for actions; the navigation bar holds only links, so plain elements fit it, and at 320 pixels the same links can sit behind one disclosure button. The account menu (Sign out) and the row menus (Remove) are menus of actions, which is what the menu button pattern and `MatMenu` are for, and `MatMenu` is already in the page's dependencies, already styled to match, and uses the overlay that works under the policy today. Nothing new is added.

What would change this: if `MatMenu` fails under the content security policy or under the accessibility check (its overlay or focus return), OPT-1's disclosure pattern serves the menus too, at the cost of writing focus handling ourselves; if the owner wanted every interactive pattern from one headless library, OPT-4.

Not found: the Angular Material documentation pages (material.angular.dev) render in the browser and could not be read here, so `MatMenu`'s behaviour is taken from its installed source, not its documentation. The date `@angular/aria` was first published was not found.

## Sources

- https://api.npmjs.org/downloads/point/last-week/@angular/material — 3,512,912 downloads, 12–18 Dec 2026. Read 19 Dec 2026.
- https://api.npmjs.org/downloads/point/last-week/@angular/cdk — 6,258,740 downloads. Read 19 Dec 2026.
- https://api.npmjs.org/downloads/point/last-week/@angular/aria — 283,517 downloads. Read 19 Dec 2026.
- https://registry.npmjs.org/@angular/material/latest — version 22.3.4, licence MIT, repository github.com/angular/components; the registry's record of all three packages was last changed 16 Dec 2026. Read 19 Dec 2026.
- https://github.com/angular/components — 25.1k stars, MIT, the home of Material, the CDK and `@angular/aria`, maintained by the Angular team. Read 19 Dec 2026.
- https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/ — site navigation built from disclosure buttons and links, without the `menu` role; Escape closes and returns focus. Read 19 Dec 2026.
- https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/ — a menu button opens a menu of actions; `aria-haspopup` and `aria-expanded` on the button. Read 19 Dec 2026.
