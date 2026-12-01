import {fileURLToPath} from 'node:url';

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

export const BOUNDARY_SYNTAX = [
  {
    selector:
      "TSAsExpression[typeAnnotation.type!='TSUnknownKeyword'][expression.callee.object.name='JSON'][expression.callee.property.name='parse']",
    message:
      '[D1] Never cast JSON.parse output. Parse to `unknown`, then validate with a zod schema (see parseSandboxMarker in packages/core/src/store/store.ts).',
  },
];

export const DETERMINISM_SYNTAX = [
  {
    selector: 'NewExpression[callee.name="Date"][arguments.length=0]',
    message:
      '[D9] Do not read the clock directly. Use nowIso() from @lilcaddie/shared.',
  },
];

export const DETERMINISM_PROPERTIES = [
  {
    object: 'Date',
    property: 'now',
    message:
      '[D9] Do not read the clock directly. Use nowIso() or newId() from @lilcaddie/shared.',
  },
  {
    object: 'Math',
    property: 'random',
    message: '[D9] No ad-hoc randomness. Use newId() from @lilcaddie/shared.',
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

export const NAMING = [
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
];

const RULES = {
  'lilcaddie/restricted-syntax': [
    'error',
    ...GOOGLE_STYLE_SYNTAX,
    ...BOUNDARY_SYNTAX,
    ...DETERMINISM_SYNTAX,
  ],
  'typescript/consistent-type-definitions': ['error', 'interface'],
  'typescript/consistent-type-imports': 'error',
  'typescript/no-namespace': 'error',
  'typescript/array-type': ['error', {default: 'array-simple'}],
  'lilcaddie/naming-convention': ['error', ...NAMING],
  'typescript/explicit-member-accessibility': [
    'error',
    {accessibility: 'no-public'},
  ],
  eqeqeq: ['error', 'always', {null: 'ignore'}],
  'no-var': 'error',
  'prefer-const': 'error',

  'typescript/ban-ts-comment': ['error', {minimumDescriptionLength: 10}],

  'typescript/no-explicit-any': 'error',
  'typescript/no-non-null-assertion': 'error',
  'typescript/explicit-module-boundary-types': 'error',
  'typescript/switch-exhaustiveness-check': [
    'error',
    {considerDefaultExhaustiveForUnions: false},
  ],
  'typescript/no-floating-promises': 'error',
  'typescript/no-misused-promises': 'error',
  'typescript/only-throw-error': 'error',
  'typescript/prefer-readonly': 'error',
  'typescript/strict-boolean-expressions': [
    'error',
    {
      allowNullableBoolean: true,
      allowNullableString: true,
      allowString: true,
      allowNumber: false,
    },
  ],
  'typescript/restrict-template-expressions': [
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

  'no-duplicate-imports': 'error',
  'typescript/no-duplicate-type-constituents': 'error',
};

const BASELINE = [
  'for-direction',
  'no-array-constructor',
  'no-async-promise-executor',
  'no-case-declarations',
  'no-compare-neg-zero',
  'no-cond-assign',
  'no-constant-binary-expression',
  'no-constant-condition',
  'no-control-regex',
  'no-debugger',
  'no-delete-var',
  'no-dupe-else-if',
  'no-duplicate-case',
  'no-empty',
  'no-empty-character-class',
  'no-empty-function',
  'no-empty-pattern',
  'no-empty-static-block',
  'no-ex-assign',
  'no-extra-boolean-cast',
  'no-fallthrough',
  'no-global-assign',
  'no-invalid-regexp',
  'no-irregular-whitespace',
  'no-loss-of-precision',
  'no-misleading-character-class',
  'no-nonoctal-decimal-escape',
  'no-prototype-builtins',
  'no-regex-spaces',
  'no-self-assign',
  'no-shadow-restricted-names',
  'no-sparse-arrays',
  'no-unassigned-vars',
  'no-unsafe-finally',
  'no-unsafe-optional-chaining',
  'no-unused-expressions',
  'no-unused-labels',
  'no-unused-private-class-members',
  'no-unused-vars',
  'no-useless-assignment',
  'no-useless-backreference',
  'no-useless-catch',
  'no-useless-constructor',
  'no-useless-escape',
  'prefer-rest-params',
  'prefer-spread',
  'preserve-caught-error',
  'require-yield',
  'use-isnan',
  'valid-typeof',
  'typescript/adjacent-overload-signatures',
  'typescript/await-thenable',
  'typescript/ban-tslint-comment',
  'typescript/class-literal-property-style',
  'typescript/consistent-generic-constructors',
  'typescript/consistent-indexed-object-style',
  'typescript/consistent-type-assertions',
  'typescript/dot-notation',
  'typescript/no-array-delete',
  'typescript/no-base-to-string',
  'typescript/no-confusing-non-null-assertion',
  'typescript/no-confusing-void-expression',
  'typescript/no-deprecated',
  'typescript/no-duplicate-enum-values',
  'typescript/no-dynamic-delete',
  'typescript/no-empty-object-type',
  'typescript/no-extra-non-null-assertion',
  'typescript/no-extraneous-class',
  'typescript/no-for-in-array',
  'typescript/no-generated-empty-object-type',
  'typescript/no-implied-eval',
  'typescript/no-inferrable-types',
  'typescript/no-invalid-void-type',
  'typescript/no-meaningless-void-operator',
  'typescript/no-misused-new',
  'typescript/no-misused-spread',
  'typescript/no-mixed-enums',
  'typescript/no-non-null-asserted-nullish-coalescing',
  'typescript/no-non-null-asserted-optional-chain',
  'typescript/no-redundant-type-constituents',
  'typescript/no-require-imports',
  'typescript/no-this-alias',
  'typescript/no-unnecessary-boolean-literal-compare',
  'typescript/no-unnecessary-condition',
  'typescript/no-unnecessary-template-expression',
  'typescript/no-unnecessary-type-arguments',
  'typescript/no-unnecessary-type-assertion',
  'typescript/no-unnecessary-type-constraint',
  'typescript/no-unnecessary-type-conversion',
  'typescript/no-unnecessary-type-parameters',
  'typescript/no-unsafe-argument',
  'typescript/no-unsafe-assignment',
  'typescript/no-unsafe-call',
  'typescript/no-unsafe-declaration-merging',
  'typescript/no-unsafe-enum-assignment',
  'typescript/no-unsafe-enum-comparison',
  'typescript/no-unsafe-function-type',
  'typescript/no-unsafe-member-access',
  'typescript/no-unsafe-return',
  'typescript/no-unsafe-unary-minus',
  'typescript/no-useless-default-assignment',
  'typescript/no-wrapper-object-types',
  'typescript/non-nullable-type-assertion-style',
  'typescript/prefer-as-const',
  'typescript/prefer-find',
  'typescript/prefer-for-of',
  'typescript/prefer-function-type',
  'typescript/prefer-includes',
  'typescript/prefer-literal-enum-member',
  'typescript/prefer-namespace-keyword',
  'typescript/prefer-nullish-coalescing',
  'typescript/prefer-optional-chain',
  'typescript/prefer-promise-reject-errors',
  'typescript/prefer-reduce-type-parameter',
  'typescript/prefer-regexp-exec',
  'typescript/prefer-return-this-type',
  'typescript/prefer-string-starts-ends-with',
  'typescript/related-getter-setter-pairs',
  'typescript/require-await',
  'typescript/restrict-plus-operands',
  'typescript/triple-slash-reference',
  'typescript/unbound-method',
  'typescript/unified-signatures',
  'typescript/use-unknown-in-catch-callback-variable',
];

const BASELINE_OPTIONS = {
  'typescript/restrict-plus-operands': [
    {
      allowAny: false,
      allowBoolean: false,
      allowNullish: false,
      allowNumberAndString: false,
      allowRegExp: false,
    },
  ],
  'typescript/return-await': ['error-handling-correctness-only'],
};

function baselineRules() {
  const rules = {};
  for (const name of [...BASELINE, ...Object.keys(BASELINE_OPTIONS)]) {
    rules[name] = ['error', ...(BASELINE_OPTIONS[name] ?? [])];
  }
  return rules;
}

const TEST_OVERRIDE = {
  files: ['**/*.test.ts'],
  rules: {
    'no-restricted-properties': ['error', ...DETERMINISM_PROPERTIES],
    'typescript/explicit-module-boundary-types': 'off',
    'typescript/no-non-null-assertion': 'off',
    'typescript/strict-boolean-expressions': 'off',
  },
};

const CATEGORIES = {
  correctness: 'off',
  suspicious: 'off',
  pedantic: 'off',
  perf: 'off',
  style: 'off',
  restriction: 'off',
  nursery: 'off',
};

export function defineLilCaddieConfig({exceptions = []} = {}) {
  if (!Array.isArray(exceptions)) {
    throw new TypeError(
      'defineLilCaddieConfig: exceptions must be an array of Oxlint override objects.'
    );
  }
  return {
    plugins: ['typescript'],
    jsPlugins: [
      {
        name: 'lilcaddie',
        specifier: fileURLToPath(new URL('./plugin.js', import.meta.url)),
      },
    ],
    categories: CATEGORIES,
    options: {
      typeAware: true,
      denyWarnings: true,
      reportUnusedDisableDirectives: 'error',
    },
    ignorePatterns: ['dist/**', 'drizzle/**', 'coverage/**'],
    rules: {...baselineRules(), ...RULES},
    overrides: [...exceptions, TEST_OVERRIDE],
  };
}
