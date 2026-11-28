# @looprig/typescript-config

The one TypeScript configuration every package extends. Private.

- `base.json` — compiler options, with `rootDir`, `outDir` and `include`
  resolved relative to the package that extends it.
- `build.json` — the same, minus tests and `src/testing/`.

A package's `tsconfig.json` is a single line:
`{"extends": "@looprig/typescript-config/base.json"}`.

Strictness is policy. Do not relax a flag here to make an error go away
(`docs/ENGINEERING.md` N1).
