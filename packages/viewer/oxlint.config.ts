import {NAMING, defineLooprigConfig} from '@looprig/oxlint-config';

export default defineLooprigConfig({
  exceptions: [
    {
      files: ['src/web/**/*.tsx'],
      rules: {
        'looprig/naming-convention': [
          'error',
          ...NAMING.map(entry =>
            entry.selector === 'function'
              ? {...entry, format: ['camelCase', 'PascalCase']}
              : entry
          ),
        ],
      },
    },
  ],
});
