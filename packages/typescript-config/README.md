# @lilcaddie/typescript-config

The one TypeScript configuration every package extends. Private.

- `base.json` — compiler options, with `rootDir`, `outDir` and `include`
  resolved relative to the package that extends it.
- `build.json` — the same, minus tests and `src/testing/`.

A package's `tsconfig.json` is usually a single line:
`{"extends": "@lilcaddie/typescript-config/base.json"}`.
The viewer adds what it alone needs: JSX and the DOM types.

Strictness is policy. Do not relax a flag here to make an error go away
(`docs/ENGINEERING.md` N1).
