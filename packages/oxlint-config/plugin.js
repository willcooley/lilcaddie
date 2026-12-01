export const NAMING_SELECTORS = [
  'typeLike',
  'variable',
  'function',
  'parameter',
];

export const NAMING_FORMATS = ['camelCase', 'PascalCase', 'UPPER_CASE'];

const FORMAT_CHECKS = {
  camelCase: name =>
    name.length === 0 ||
    (name[0] === name[0].toLowerCase() && !name.includes('_')),
  PascalCase: name =>
    name.length === 0 ||
    (name[0] === name[0].toUpperCase() && !name.includes('_')),
  UPPER_CASE: name =>
    name === name.toUpperCase() &&
    !name.startsWith('_') &&
    !name.endsWith('_') &&
    !name.includes('__'),
};

const SELECTOR_LABELS = {
  typeLike: 'Type',
  variable: 'Variable',
  function: 'Function',
  parameter: 'Parameter',
};

export function namingProblem(name, option) {
  let rest = name;
  if (rest.startsWith('_')) {
    if (option.leadingUnderscore !== 'allow') {
      return 'must not have a leading underscore';
    }
    rest = rest.slice(1);
  }
  if (option.format.some(format => FORMAT_CHECKS[format](rest))) return null;
  return `must match one of the following formats: ${option.format.join(', ')}`;
}

function identifiersOf(pattern) {
  if (pattern === null || pattern === undefined) return [];
  switch (pattern.type) {
    case 'Identifier':
      return [pattern];
    case 'ArrayPattern':
      return pattern.elements.flatMap(identifiersOf);
    case 'ObjectPattern':
      return pattern.properties.flatMap(property =>
        identifiersOf(
          property.type === 'RestElement' ? property : property.value
        )
      );
    case 'RestElement':
      return identifiersOf(pattern.argument);
    case 'AssignmentPattern':
      return identifiersOf(pattern.left);
    default:
      return [];
  }
}

function parseNamingOptions(options) {
  const bySelector = new Map();
  for (const option of options) {
    if (!NAMING_SELECTORS.includes(option?.selector)) {
      throw new TypeError(
        `lilcaddie/naming-convention: unknown selector ${JSON.stringify(option?.selector)}. Use one of ${NAMING_SELECTORS.join(', ')}.`
      );
    }
    if (
      !Array.isArray(option.format) ||
      option.format.length === 0 ||
      option.format.some(format => !NAMING_FORMATS.includes(format))
    ) {
      throw new TypeError(
        `lilcaddie/naming-convention: the format of ${option.selector} must be a list of ${NAMING_FORMATS.join(', ')}.`
      );
    }
    bySelector.set(option.selector, option);
  }
  return bySelector;
}

const namingConvention = {
  meta: {
    type: 'suggestion',
    docs: {description: 'Enforce the naming of ENGINEERING.md G2.'},
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          selector: {enum: NAMING_SELECTORS},
          format: {type: 'array', items: {enum: NAMING_FORMATS}},
          leadingUnderscore: {enum: ['allow', 'forbid']},
        },
        required: ['selector', 'format'],
        additionalProperties: false,
      },
    },
  },
  create(context) {
    const options = parseNamingOptions(context.options);

    function check(selector, identifier) {
      const option = options.get(selector);
      if (option === undefined || identifier?.type !== 'Identifier') return;
      const problem = namingProblem(identifier.name, option);
      if (problem === null) return;
      context.report({
        node: identifier,
        message: `[G2] ${SELECTOR_LABELS[selector]} name \`${identifier.name}\` ${problem}.`,
      });
    }

    function checkFunction(node) {
      check('function', node.id);
      checkParameters(node);
    }

    function checkParameters(node) {
      for (const parameter of node.params) {
        for (const identifier of identifiersOf(parameter)) {
          if (identifier.name === 'this') continue;
          check('parameter', identifier);
        }
      }
    }

    function checkType(node) {
      check('typeLike', node.id);
    }

    return {
      VariableDeclarator(node) {
        for (const identifier of identifiersOf(node.id)) {
          check('variable', identifier);
        }
      },
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      TSDeclareFunction: checkFunction,
      TSEmptyBodyFunctionExpression: checkParameters,
      ArrowFunctionExpression: checkParameters,
      ClassDeclaration: checkType,
      ClassExpression: checkType,
      TSInterfaceDeclaration: checkType,
      TSTypeAliasDeclaration: checkType,
      TSEnumDeclaration: checkType,
      TSTypeParameter(node) {
        check('typeLike', node.name);
      },
    };
  },
};

const restrictedSyntax = {
  meta: {
    type: 'suggestion',
    docs: {description: 'Disallow the syntax the selectors match.'},
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          selector: {type: 'string'},
          message: {type: 'string'},
        },
        required: ['selector', 'message'],
        additionalProperties: false,
      },
    },
  },
  create(context) {
    const visitor = {};
    for (const {selector, message} of context.options) {
      visitor[selector] = node => {
        context.report({node, message});
      };
    }
    return visitor;
  },
};

export const plugin = {
  meta: {name: 'lilcaddie'},
  rules: {
    'naming-convention': namingConvention,
    'restricted-syntax': restrictedSyntax,
  },
};

export default plugin;
