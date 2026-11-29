// The one ESLint configuration for every looprig package.
//
// Every rule here enforces a written rule in docs/ENGINEERING.md (the rule id
// is in each message). If you are an agent and a rule blocks you: fix the code.
// Inline `eslint-disable` comments are switched off and will not work. A
// genuine exception is a reviewed, commented entry in the `exceptions` list of
// the affected package's own eslint.config.js.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

// --- no-restricted-syntax, split by concern so exceptions can compose them ---

/** Google TypeScript Style Guide (ENGINEERING.md §1). */
export const GOOGLE_STYLE_SYNTAX = [
  {
    selector: 'ExportDefaultDeclaration',
    message: '[G1] Use named exports. Default exports are not allowed.',
  },
  {
    selector: 'TSEnumDeclaration[const=true]',
    message:
      '[G4] No const enums. Use an `as const` tuple and derive the union type.',
  },
  {
    selector: 'TSModuleDeclaration[kind="namespace"]',
    message: '[G1] No namespaces. Use ES modules.',
  },
  {
    selector: 'PropertyDefinition[key.type="PrivateIdentifier"]',
    message: '[G5] Use the `private` modifier, not #private fields.',
  },
  {
    selector: 'ForInStatement',
    message: '[G6] Use for...of over Object.keys/entries, not for...in.',
  },
];

/** Parse external data; never cast it (ENGINEERING.md §2, D1). */
export const BOUNDARY_SYNTAX = [
  {
    selector:
      "TSAsExpression[typeAnnotation.type!='TSUnknownKeyword'][expression.callee.object.name='JSON'][expression.callee.property.name='parse']",
    message:
      '[D1] Never cast JSON.parse output. Parse to `unknown`, then validate with a zod schema (see parseSandboxMarker in packages/core/src/store/store.ts).',
  },
];

/** One clock, so output is reproducible (ENGINEERING.md §2, D9). */
export const DETERMINISM_SYNTAX = [
  {
    selector: 'NewExpression[callee.name="Date"][arguments.length=0]',
    message:
      '[D9] Do not read the clock directly. Use nowIso() from @looprig/shared.',
  },
];

export const DETERMINISM_PROPERTIES = [
  {
    object: 'Date',
    property: 'now',
    message:
      '[D9] Do not read the clock directly. Use nowIso() or newId() from @looprig/shared.',
  },
  {
    object: 'Math',
    property: 'random',
    message: '[D9] No ad-hoc randomness. Use newId() from @looprig/shared.',
  },
];

export const ENV_PROPERTIES = [
  {
    object: 'process',
    property: 'env',
    message:
      '[R1] Do not read process.env directly. Add the name to ENV in packages/shared/src/env.ts and use readEnv()/envFlag().',
  },
];

const RULES = {
  // --- §1 Google TypeScript Style Guide ----------------------------------
  'no-restricted-syntax': [
    'error',
    ...GOOGLE_STYLE_SYNTAX,
    ...BOUNDARY_SYNTAX,
    ...DETERMINISM_SYNTAX,
  ],
  '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
  '@typescript-eslint/consistent-type-imports': 'error',
  '@typescript-eslint/no-namespace': 'error',
  '@typescript-eslint/array-type': ['error', {default: 'array-simple'}],
  '@typescript-eslint/naming-convention': [
    'error',
    {selector: 'typeLike', format: ['PascalCase']},
    {
      selector: 'variable',
      format: ['camelCase', 'UPPER_CASE'],
      leadingUnderscore: 'allow',
    },
    {selector: 'function', format: ['camelCase']},
    {
      selector: 'parameter',
      format: ['camelCase'],
      leadingUnderscore: 'allow',
    },
  ],
  // [G5] Members are public by default; writing `public` is noise.
  '@typescript-eslint/explicit-member-accessibility': [
    'error',
    {accessibility: 'no-public'},
  ],
  eqeqeq: ['error', 'always', {null: 'ignore'}],
  'no-var': 'error',
  'prefer-const': 'error',

  // --- §2 Outside data and failure ----------------------------------------
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-non-null-assertion': 'error',
  '@typescript-eslint/explicit-module-boundary-types': 'error',
  '@typescript-eslint/switch-exhaustiveness-check': [
    'error',
    {considerDefaultExhaustiveForUnions: false},
  ],
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/no-misused-promises': 'error',
  '@typescript-eslint/only-throw-error': 'error',
  '@typescript-eslint/prefer-readonly': 'error',
  '@typescript-eslint/strict-boolean-expressions': [
    'error',
    {
      allowNullableBoolean: true,
      allowNullableString: true,
      allowString: true,
      allowNumber: false,
    },
  ],
  '@typescript-eslint/restrict-template-expressions': [
    'error',
    {allowNumber: true, allowBoolean: true},
  ],
  'no-console': 'error',
  'no-param-reassign': 'error',
  'no-restricted-properties': [
    'error',
    ...DETERMINISM_PROPERTIES,
    ...ENV_PROPERTIES,
  ],

  // --- §3 One source of truth ----------------------------------------------
  'no-duplicate-imports': 'error',
  '@typescript-eslint/no-duplicate-type-constituents': 'error',
};

/**
 * Tests set environment variables to exercise env-driven behaviour, and may
 * use `!` and loose truthiness on values the test itself constructed.
 */
const TEST_OVERRIDE = {
  files: ['**/*.test.ts'],
  rules: {
    'no-restricted-properties': ['error', ...DETERMINISM_PROPERTIES],
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-non-null-assertion': 'off',
    '@typescript-eslint/strict-boolean-expressions': 'off',
  },
};

/**
 * Builds a package's ESLint config.
 *
 * @param {object} options
 * @param {string} options.tsconfigRootDir The package directory
 *     (`import.meta.dirname` in the package's eslint.config.js).
 * @param {readonly object[]} [options.exceptions] Reviewed, commented
 *     overrides for specific files in that package. Each must say which rule
 *     it relaxes and why.
 */
export function defineLooprigConfig({tsconfigRootDir, exceptions = []}) {
  if (typeof tsconfigRootDir !== 'string' || tsconfigRootDir === '') {
    throw new TypeError(
      'defineLooprigConfig: pass tsconfigRootDir: import.meta.dirname from the package eslint.config.js.'
    );
  }
  if (!Array.isArray(exceptions)) {
    throw new TypeError(
      'defineLooprigConfig: exceptions must be an array of ESLint config objects.'
    );
  }
  return tseslint.config(
    {ignores: ['dist/**', 'drizzle/**', 'coverage/**']},
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
    {
      linterOptions: {
        // [N1] Rules cannot be switched off from inside a source file.
        noInlineConfig: true,
        reportUnusedDisableDirectives: 'error',
      },
      languageOptions: {
        parserOptions: {projectService: true, tsconfigRootDir},
      },
      rules: RULES,
    },
    ...exceptions,
    TEST_OVERRIDE,
    prettier
  );
}
