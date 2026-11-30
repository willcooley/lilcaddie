import {
  BOUNDARY_SYNTAX,
  ENV_PROPERTIES,
  GOOGLE_STYLE_SYNTAX,
  defineLooprigConfig,
} from '@looprig/oxlint-config';

export default defineLooprigConfig({
  exceptions: [
    {
      files: ['src/env.ts'],
      rules: {
        'looprig/restricted-syntax': [
          'error',
          ...GOOGLE_STYLE_SYNTAX,
          ...BOUNDARY_SYNTAX,
        ],
        'no-restricted-properties': 'off',
      },
    },
    {
      files: ['src/ids.ts'],
      rules: {'no-restricted-properties': ['error', ...ENV_PROPERTIES]},
    },
  ],
});
