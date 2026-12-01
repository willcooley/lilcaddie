import {NAMING, defineLilCaddieConfig} from '@lilcaddie/oxlint-config';

export default defineLilCaddieConfig({
  exceptions: [
    {
      files: ['src/web/**/*.tsx'],
      rules: {
        'lilcaddie/naming-convention': [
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
