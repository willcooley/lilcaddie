import * as os from 'node:os';
import * as path from 'node:path';
import {describe, expect, it} from 'vitest';

import {errorChain, isLooprigError} from '@looprig/shared';

import {parseArtifactTemplate, renderArtifact} from './artifact.js';
import {compileTemplate} from './template.js';

const render = (source: string, data: unknown) =>
  compileTemplate(source, 'test')(data);

/** Asserts a template is rejected when compiled; returns the message. */
function rejection(source: string): string {
  let caught: unknown;
  try {
    compileTemplate(source, 'report.md body');
  } catch (error) {
    caught = error;
  }
  expect(isLooprigError(caught, 'E_INVALID_DEFINITION')).toBe(true);
  return errorChain(caught);
}

describe('compileTemplate', () => {
  it('substitutes values by dotted path', () => {
    expect(
      render('Run {{run.id}} of {{ run.loop }}.', {
        run: {id: 'r_1', loop: 'bugfix'},
      })
    ).toBe('Run r_1 of bugfix.');
  });

  it('renders a missing value as nothing, not as "undefined"', () => {
    expect(
      render('[{{a}}][{{a.b.c}}][{{run.goal}}]', {run: {goal: null}})
    ).toBe('[][][]');
  });

  it('formats scalars, lists and objects deterministically', () => {
    const data = {n: 0, flag: false, tags: ['a', 'b'], obj: {b: 1, a: 2}};
    expect(render('{{n}} {{flag}} {{tags}} {{obj}}', data)).toBe(
      '0 false a, b {"a":2,"b":1}'
    );
  });

  it('applies filters, in order', () => {
    const data = {name: '  Fix  ', items: [1, 2, 3], ok: true, bad: false};
    expect(render('{{name | trim | upper}}', data)).toBe('FIX');
    expect(
      render('{{items | len}} {{name | len}} {{missing | len}}', data)
    ).toBe('3 7 0');
    expect(render('[{{ok | mark}}][{{bad | mark}}]', data)).toBe('[x][ ]');
    expect(render('{{ok | passfail}}/{{bad | passfail}}', data)).toBe(
      'PASS/FAIL'
    );
    expect(render('{{items | json}}', data)).toBe('[1,2,3]');
  });

  it('iterates with each, resolving item fields first', () => {
    const data = {
      title: 'outer',
      phases: [
        {title: 'Reproduce', pass: true},
        {title: 'Fix', pass: false},
      ],
    };
    expect(
      render(
        '{{#each phases}}{{@number}}. {{title}} [{{pass | mark}}]\n{{/each}}',
        data
      )
    ).toBe('1. Reproduce [x]\n2. Fix [ ]\n');
  });

  it('falls back to the outer scope inside each, and supports this', () => {
    expect(
      render('{{#each tags}}{{prefix}}{{this}};{{/each}}', {
        prefix: '#',
        tags: ['a', 'b'],
      })
    ).toBe('#a;#b;');
  });

  it('renders the else branch of an empty each', () => {
    expect(render('{{#each items}}x{{else}}none{{/each}}', {items: []})).toBe(
      'none'
    );
    expect(render('{{#each missing}}x{{else}}none{{/each}}', {})).toBe('none');
  });

  it('supports if, unless and else; an empty list is falsy', () => {
    const template = '{{#if xs}}some{{else}}none{{/if}}';
    expect(render(template, {xs: [1]})).toBe('some');
    expect(render(template, {xs: []})).toBe('none');
    expect(render(template, {})).toBe('none');
    expect(render('{{#unless done}}pending{{/unless}}', {done: false})).toBe(
      'pending'
    );
    expect(render('{{#unless done}}pending{{/unless}}', {done: true})).toBe('');
  });

  it('nests blocks', () => {
    const data = {
      phases: [
        {id: 'a', gates: [{gate: 'g1', pass: true}]},
        {id: 'b', gates: []},
      ],
    };
    expect(
      render(
        '{{#each phases}}{{id}}:{{#each gates}}{{gate}}{{else}}-{{/each}};{{/each}}',
        data
      )
    ).toBe('a:g1;b:-;');
  });

  it('reads only own properties, so prototype names resolve to nothing', () => {
    expect(
      render(
        '[{{constructor}}][{{a.constructor}}][{{__proto__}}][{{a.toString}}]',
        {
          a: {},
        }
      )
    ).toBe('[][][][]');
  });

  it('is deterministic: the same data renders the same text', () => {
    const template = compileTemplate(
      '{{#each a}}{{this}}{{/each}}{{b | json}}',
      't'
    );
    const data = {a: [3, 1, 2], b: {z: 1, y: 2}};
    expect(template(data)).toBe(template(structuredClone(data)));
  });

  it.each([
    ['an unknown block', '{{#loop xs}}{{/loop}}', /unknown block/],
    ['an unknown filter', '{{x | shout}}', /unknown filter "shout"/],
    ['an unclosed block', '{{#if x}}never closed', /is never closed/],
    ['a mismatched close', '{{#if x}}{{/each}}', /does not close/],
    ['a stray close', 'text{{/if}}', /does not close anything/],
    ['a stray else', '{{else}}', /outside a block/],
    ['an empty tag', '{{ }}', /is empty/],
    ['a block with no path', '{{#if}}x{{/if}}', /needs exactly one path/],
  ])('rejects %s when compiled, naming the template', (_, source, pattern) => {
    const message = rejection(source);
    expect(message).toMatch(pattern);
    expect(message).toMatch(/^report\.md body: /);
  });
});

describe('artifact templates', () => {
  const root = path.join(os.tmpdir(), 'looprig-artifact-root');
  const report = parseArtifactTemplate(
    {
      name: 'run-report',
      output: 'docs/looprig/{{run.id}}.md',
      body: '# {{run.loop}}\r\n\r\nGoal: {{run.goal}}\n\n\n',
    },
    'run-report.json'
  );
  const data = {run: {id: 'r_1', loop: 'bugfix', goal: 'Fix login'}};

  it('renders the path and body, normalizing line endings', () => {
    const rendered = renderArtifact(root, report, data);
    expect(rendered.path).toBe('docs/looprig/r_1.md');
    // CRLF becomes LF and the file ends with exactly one newline, so the
    // bytes are identical on every platform.
    expect(rendered.content).toBe('# bugfix\n\nGoal: Fix login\n');
    expect(rendered.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives the same bytes for the same data, and different for different', () => {
    const again = renderArtifact(root, report, structuredClone(data));
    expect(again.sha256).toBe(renderArtifact(root, report, data).sha256);
    expect(again.dataSha256).toBe(
      renderArtifact(root, report, data).dataSha256
    );
    const other = renderArtifact(root, report, {
      run: {...data.run, goal: 'Fix logout'},
    });
    expect(other.sha256).not.toBe(again.sha256);
    expect(other.dataSha256).not.toBe(again.dataSha256);
  });

  it('hashes the template, so an edited template is a different template', () => {
    const edited = parseArtifactTemplate(
      {
        name: 'run-report',
        output: 'docs/looprig/{{run.id}}.md',
        body: 'changed',
      },
      't'
    );
    expect(edited.sha256).not.toBe(report.sha256);
  });

  it.each([
    ['a parent directory', '../outside.md'],
    ['a path built from an unset value', '{{run.missing}}'],
    ['a traversal built from data', 'docs/{{run.evil}}/x.md'],
    ['an absolute path', path.join(os.tmpdir(), 'elsewhere.md')],
  ])('refuses to render to %s', (_, output) => {
    const template = parseArtifactTemplate({name: 'x', output, body: ''}, 't');
    let caught: unknown;
    try {
      renderArtifact(root, template, {run: {evil: '../../..'}});
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('rejects a malformed template definition, and a broken body, at load', () => {
    for (const input of [
      null,
      {name: 'Run Report', output: 'a.md', body: ''},
      {name: 'x', output: '', body: ''},
      {name: 'x', output: 'a.md', body: '', typo: true},
      {name: 'x', output: 'a.md', body: '{{#if a}}unclosed'},
      {name: 'x', output: '{{a | nope}}.md', body: ''},
    ]) {
      let caught: unknown;
      try {
        parseArtifactTemplate(input, 't');
      } catch (error) {
        caught = error;
      }
      expect(isLooprigError(caught, 'E_INVALID_DEFINITION')).toBe(true);
    }
  });
});
