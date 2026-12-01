import {
  BOUNDARY_SYNTAX,
  ENV_PROPERTIES,
  GOOGLE_STYLE_SYNTAX,
  defineLilCaddieConfig,
} from '@lilcaddie/oxlint-config';

export default defineLilCaddieConfig({
  exceptions: [
    {
      files: ['src/env.ts'],
      rules: {
        'lilcaddie/restricted-syntax': [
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
