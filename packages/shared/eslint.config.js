import {
  BOUNDARY_SYNTAX,
  ENV_PROPERTIES,
  GOOGLE_STYLE_SYNTAX,
  defineLooprigConfig,
} from '@looprig/eslint-config';

export default defineLooprigConfig({
  tsconfigRootDir: import.meta.dirname,
  // Reviewed exceptions. Each one names the rule it relaxes and why.
  exceptions: [
    {
      // [D9][R1] The single module allowed to read the clock and process.env.
      // Everything else goes through nowIso() / readEnv().
      files: ['src/env.ts'],
      rules: {
        'no-restricted-syntax': [
          'error',
          ...GOOGLE_STYLE_SYNTAX,
          ...BOUNDARY_SYNTAX,
        ],
        'no-restricted-properties': 'off',
      },
    },
    {
      // [D9] The single module allowed to mint ids from time and randomness.
      files: ['src/ids.ts'],
      rules: {'no-restricted-properties': ['error', ...ENV_PROPERTIES]},
    },
  ],
});
