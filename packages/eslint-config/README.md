# @looprig/eslint-config

The one ESLint configuration every package extends. Private.

Each rule enforces a numbered rule in `docs/ENGINEERING.md`, and the error
message carries that number (`[D1]`, `[G4]`, …).

A package's `eslint.config.js`:

```js
import {defineLooprigConfig} from '@looprig/eslint-config';

export default defineLooprigConfig({tsconfigRootDir: import.meta.dirname});
```

Inline `eslint-disable` comments are switched off. A genuine exception goes in
that package's own config, as an entry in `exceptions` that names the rule and
the reason — `packages/shared/eslint.config.js` shows the form. Adding one
changes the project's rules: ask first.
