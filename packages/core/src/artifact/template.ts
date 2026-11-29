/**
 * A deliberately small, deterministic template language for artifacts.
 *
 *   {{path.to.value}}            a value
 *   {{value | json}}             a filter: json, len, upper, lower, trim,
 *                                mark (truthy → "x"), passfail
 *   {{#each list}}…{{/each}}     iterate; inside, an item's fields resolve
 *                                first; also {{this}}, {{@index}}, {{@number}}
 *   {{#if x}}…{{else}}…{{/if}}   and {{#unless x}}…{{/unless}}
 *
 * There is no clock, no randomness and no I/O: output depends only on the
 * template and the data. That is what makes an artifact reproducible.
 */
import {LooprigError, canonicalJson} from '@looprig/shared';

type TemplateNode =
  | {readonly kind: 'text'; readonly value: string}
  | {readonly kind: 'value'; readonly path: string; readonly filters: string[]}
  | BlockNode;

interface BlockNode {
  readonly kind: 'block';
  readonly block: BlockKind;
  readonly path: string;
  readonly main: TemplateNode[];
  readonly alternative: TemplateNode[];
}

const BLOCK_KINDS = ['each', 'if', 'unless'] as const;
type BlockKind = (typeof BLOCK_KINDS)[number];

const FILTERS: Readonly<Record<string, (value: unknown) => unknown>> = {
  json: value => canonicalJson(value ?? null),
  len: value => {
    if (typeof value === 'string' || Array.isArray(value)) return value.length;
    if (value !== null && typeof value === 'object') {
      return Object.keys(value).length;
    }
    return 0;
  },
  upper: value => format(value).toUpperCase(),
  lower: value => format(value).toLowerCase(),
  trim: value => format(value).trim(),
  mark: value => (isTruthy(value) ? 'x' : ' '),
  passfail: value => (isTruthy(value) ? 'PASS' : 'FAIL'),
};

/** A parsed template. Rendering it cannot fail. */
export type CompiledTemplate = (data: unknown) => string;

/**
 * One `{{…}}`, with what is between the braces taken whole and split
 * afterwards. Written so that no two parts of it can match the same
 * character: a template is a repository's file, and a pattern that tried
 * the spaces after `{{` several ways took seconds on a long run of them.
 */
const TOKEN = /\{\{([^{}]*)\}\}/g;

/** What is between a token's braces: its sigil, and the rest, trimmed. */
function tokenParts(inner: string): {sigil: string; body: string} {
  const trimmed = inner.trim();
  const sigil =
    trimmed.startsWith('#') || trimmed.startsWith('/') ? trimmed.charAt(0) : '';
  return {sigil, body: trimmed.slice(sigil.length).trim()};
}

function isBlockKind(value: string): value is BlockKind {
  return (BLOCK_KINDS as readonly string[]).includes(value);
}

/** Truthiness for templates: empty arrays count as false. */
function isTruthy(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

function format(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (
    Array.isArray(value) &&
    value.every(item => item === null || typeof item !== 'object')
  ) {
    return value.map(format).join(', ');
  }
  return canonicalJson(value);
}

/**
 * Resolves a dotted path against the scope stack, innermost frame first.
 * Only own properties are read, so `constructor` or `__proto__` in a template
 * resolves to nothing rather than to something inherited.
 */
function lookup(path: string, scope: readonly unknown[]): unknown {
  if (path === 'this' || path === '.') return scope.at(-1);
  const [head, ...rest] = path.split('.');
  if (head === undefined) return undefined;
  for (let index = scope.length - 1; index >= 0; index--) {
    const frame = scope[index];
    if (
      frame !== null &&
      typeof frame === 'object' &&
      Object.hasOwn(frame, head)
    ) {
      let current: unknown = (frame as Record<string, unknown>)[head];
      for (const key of rest) {
        if (
          current === null ||
          typeof current !== 'object' ||
          !Object.hasOwn(current, key)
        ) {
          return undefined;
        }
        // A read, not a write, and only of a key the object itself owns (checked
        // just above): nothing is assigned through the path.
        // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop
        current = (current as Record<string, unknown>)[key];
      }
      return current;
    }
  }
  return undefined;
}

function renderNodes(
  nodes: readonly TemplateNode[],
  scope: readonly unknown[]
): string {
  let output = '';
  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        output += node.value;
        break;
      case 'value': {
        let value = lookup(node.path, scope);
        for (const name of node.filters) value = FILTERS[name]?.(value);
        output += format(value);
        break;
      }
      case 'block': {
        const value = lookup(node.path, scope);
        if (node.block === 'each') {
          const items = Array.isArray(value)
            ? (value as unknown[])
            : value !== null && typeof value === 'object'
              ? Object.values(value)
              : [];
          if (items.length === 0) {
            output += renderNodes(node.alternative, scope);
          }
          for (const [index, item] of items.entries()) {
            output += renderNodes(node.main, [
              ...scope,
              {'@index': index, '@number': index + 1},
              item,
            ]);
          }
        } else {
          const wanted = node.block === 'if';
          output += renderNodes(
            isTruthy(value) === wanted ? node.main : node.alternative,
            scope
          );
        }
        break;
      }
    }
  }
  return output;
}

/**
 * Parses a template. Every syntax error — an unknown block or filter, an
 * unclosed or mismatched block — is reported here, when the template is
 * loaded, so rendering can never fail halfway through a run.
 *
 * @param where Names the template in error messages.
 * @throws LooprigError `E_INVALID_DEFINITION`.
 */
export function compileTemplate(
  source: string,
  where: string
): CompiledTemplate {
  const fail = (problem: string, hint: string): never => {
    throw new LooprigError(`${where}: ${problem}`, {
      code: 'E_INVALID_DEFINITION',
      hint,
    });
  };
  const root: TemplateNode[] = [];
  /** Open blocks, innermost last, with the list new nodes are appended to. */
  const open: Array<{block: BlockNode; target: TemplateNode[]}> = [];
  const target = (): TemplateNode[] => open.at(-1)?.target ?? root;
  let consumed = 0;
  for (const token of source.matchAll(TOKEN)) {
    if (token.index > consumed) {
      target().push({kind: 'text', value: source.slice(consumed, token.index)});
    }
    consumed = token.index + token[0].length;
    const {sigil, body} = tokenParts(token[1] ?? '');
    if (sigil === '#') {
      const [name = '', ...rest] = body.split(/\s+/);
      if (!isBlockKind(name)) {
        fail(
          `unknown block "{{#${name}}}".`,
          `Blocks are ${BLOCK_KINDS.map(k => `{{#${k}}}`).join(', ')}.`
        );
        continue;
      }
      if (rest.length !== 1) {
        fail(
          `"{{#${body}}}" needs exactly one path.`,
          `Write {{#${name} path.to.value}}.`
        );
      }
      const block: BlockNode = {
        kind: 'block',
        block: name,
        path: rest.join(' '),
        main: [],
        alternative: [],
      };
      target().push(block);
      open.push({block, target: block.main});
    } else if (sigil === '/') {
      const innermost = open.pop();
      if (innermost?.block.block !== body) {
        fail(
          `"{{/${body}}}" does not close ${innermost === undefined ? 'anything' : `"{{#${innermost.block.block}}}"`}.`,
          'Close blocks in the reverse of the order they were opened.'
        );
      }
    } else if (body === 'else') {
      const innermost = open.at(-1);
      if (innermost === undefined) {
        fail(
          '"{{else}}" is outside a block.',
          'Use it inside {{#if}}, {{#unless}} or {{#each}}.'
        );
        continue;
      }
      innermost.target = innermost.block.alternative;
    } else {
      const [path = '', ...filters] = body.split('|').map(part => part.trim());
      if (path === '') {
        fail('"{{}}" is empty.', 'Write {{path.to.value}}.');
      }
      for (const name of filters) {
        if (!Object.hasOwn(FILTERS, name)) {
          fail(
            `unknown filter "${name}".`,
            `Filters are ${Object.keys(FILTERS).join(', ')}.`
          );
        }
      }
      target().push({kind: 'value', path, filters});
    }
  }
  const unclosed = open.at(-1);
  if (unclosed !== undefined) {
    fail(
      `"{{#${unclosed.block.block} ${unclosed.block.path}}}" is never closed.`,
      `Add {{/${unclosed.block.block}}}.`
    );
  }
  if (consumed < source.length) {
    root.push({kind: 'text', value: source.slice(consumed)});
  }
  return data => renderNodes(root, [data]);
}
