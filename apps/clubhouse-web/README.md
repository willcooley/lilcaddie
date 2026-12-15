# @lilcaddie/clubhouse-web

The Clubhouse page, in Angular with Angular Material. It is an empty page so
far: the build, the packages and a heading. What it will show is in
[`docs/features/clubhouse-record-link`](../../docs/features/clubhouse-record-link/architecture.md).

It needs Node 22.22.3 or newer, 24.15 or newer, or 26 or newer, because
Angular 22 starts on nothing older. `mise install` at the root of the
repository installs one that fits.

```sh
pnpm --filter @lilcaddie/clubhouse-web build
pnpm --filter @lilcaddie/clubhouse-web test
```
