import {defineLooprigConfig} from '@looprig/eslint-config';

export default defineLooprigConfig({
  tsconfigRootDir: import.meta.dirname,
  // Reviewed exceptions. Each one names the rule it relaxes and why.
  exceptions: [
    {
      // [G2] React requires a component to be a function whose name starts
      // with a capital: `<RunList />` is a component, `<runList />` is an HTML
      // tag that does not exist. So in the page's .tsx files, and only there,
      // a function may also be PascalCase. Everything else in G2 is restated
      // unchanged, because an override replaces the whole rule.
      files: ['src/web/**/*.tsx'],
      rules: {
        '@typescript-eslint/naming-convention': [
          'error',
          {selector: 'typeLike', format: ['PascalCase']},
          {
            selector: 'variable',
            format: ['camelCase', 'UPPER_CASE'],
            leadingUnderscore: 'allow',
          },
          {selector: 'function', format: ['camelCase', 'PascalCase']},
          {
            selector: 'parameter',
            format: ['camelCase'],
            leadingUnderscore: 'allow',
          },
        ],
      },
    },
  ],
});
