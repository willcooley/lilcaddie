# @lilcaddie/oxlint-config

The one [Oxlint](https://oxc.rs/docs/guide/usage/linter) configuration every
package extends. Private.

Each rule enforces a numbered rule in `docs/ENGINEERING.md`, and the message
carries that number (`[D1]`, `[G4]`, …).

A package's `oxlint.config.ts`:

```ts
import {defineLilCaddieConfig} from '@lilcaddie/oxlint-config';

export default defineLilCaddieConfig();
```

and its `lint` script, with `@lilcaddie/oxlint-config`, `oxlint` and
`oxlint-tsgolint` in its `devDependencies`:

```json
"lint": "oxlint src && lilcaddie-no-inline-config src"
```

## What is in it

| File                  | What it is                                                                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.js`            | `defineLilCaddieConfig`, and the lists an exception composes (`GOOGLE_STYLE_SYNTAX`, `NAMING`, …). Oxlint's categories are all off: only the rules named in the file run.  |
| `plugin.js`           | The `lilcaddie` plugin: `restricted-syntax` and `naming-convention`, the two rules Oxlint has no built-in for.                                                             |
| `no_inline_config.js` | `lilcaddie-no-inline-config`: fails if a source file holds an `oxlint-disable` or `eslint-disable` comment. Oxlint has no setting that ignores them, so this refuses them. |

The rules that need types (`no-floating-promises`,
`strict-boolean-expressions`, …) run in `oxlint-tsgolint`, switched on by
`options.typeAware` in the config. It reads each package's `tsconfig.json`.

## Exceptions

A genuine exception goes in that package's own config, as an entry in
`exceptions` that names the rule and the reason —
`packages/shared/oxlint.config.ts` shows the form. An override replaces a
rule's whole setting, so it restates what it keeps. Adding one changes the
project's rules: ask first.

## Changing it

- A new rule goes in `RULES` in `index.js`, with its `ENGINEERING.md` id in the
  message where the rule takes one. Plant a violation and watch it fail before
  relying on it.
- `plugin.js` runs on Oxlint's JS plugin interface, which Oxlint calls alpha
  and does not hold to semver. After upgrading `oxlint`, plant a violation of
  `[G1]` and of `[G2]` and check both are still reported.
- `naming-convention` covers only what this project uses: the selectors
  `typeLike`, `variable`, `function` and `parameter`, the formats `camelCase`,
  `PascalCase` and `UPPER_CASE`, and `leadingUnderscore`.

## What ESLint checked that this does not

The configuration came from ESLint with typescript-eslint's
`strictTypeChecked` and `stylisticTypeChecked` presets. Two of their rules
have no Oxlint rule: `no-octal`, which cannot occur in an ES module, and
`@typescript-eslint/no-unsafe-class-instance-assignment`.
