import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import type {ArchitectureView} from '../api.js';
import {PartButton, connectionWords} from './architecture_diagram.js';
import {ArchitectureShown} from './architecture_page.js';

type MarkedPart = ArchitectureView['parts'][number];
type RuleView = ArchitectureView['rules'][number];

function part(id: string, more: Partial<MarkedPart> = {}): MarkedPart {
  return {
    id,
    kind: 'package',
    name: id.slice(id.indexOf(':') + 1),
    files: 3,
    dependsOn: 1,
    dependedOnBy: 0,
    drawn: true,
    broken: 0,
    ...more,
  };
}

function rule(more: Partial<RuleView>): RuleView {
  return {
    id: 'D1',
    title: 'Parse outside data',
    file: 'docs/STANDARDS.md',
    line: 12,
    state: 'not-checked',
    judgedBy: null,
    outdated: false,
    places: [],
    restates: [],
    reading: null,
    ...more,
  };
}

const VIEW: ArchitectureView = {
  state: 'part',
  application: 'shop',
  indexedAt: '2026-12-22T10:00:00.000Z',
  part: part('package:api'),
  path: [
    {id: 'app', name: 'Application'},
    {id: 'package:api', name: 'api'},
  ],
  parts: [
    part('module:api/src', {kind: 'module'}),
    part('module:api/old', {kind: 'module', drawn: false}),
  ],
  outside: [part('package:store')],
  connections: [{from: 'module:api/src', to: 'package:store', files: 4}],
  leftOut: 1,
  unresolved: 0,
  facts: [{basis: 'measured', text: 'It holds 3 files.'}],
  explanation: null,
  writeWith: 'lilcaddie map propose explanation package:api',
  features: [],
  topics: [],
  walkthrough: null,
  advice: [],
  clear: ['circle', 'hub', 'long-file', 'untested'],
  rules: [],
  rulesFiles: {files: ['AGENTS.md'], lookedFor: ['AGENTS.md'], unread: []},
  checkedAt: null,
  waiting: 0,
};

/** The words a person reads, without the markup around them. */
function wordsOf(more: Partial<ArchitectureView>): string {
  return renderToStaticMarkup(<ArchitectureShown answer={{...VIEW, ...more}} />)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

function markupOf(more: Partial<ArchitectureView> = {}): string {
  return renderToStaticMarkup(
    <ArchitectureShown answer={{...VIEW, ...more}} />
  );
}

describe('the architecture page', () => {
  it('links each step of the path to its own address', () => {
    // Arrange
    const view = {};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toMatch(/href="#\/architecture"[^>]*>Application</);
  });

  it('lists every part as a link, one left out of the diagram included, with how many are left out', () => {
    // Arrange
    const view = {};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toContain('href="#/architecture/module%3Aapi%2Fsrc"');
    expect(markup).toContain('href="#/architecture/module%3Aapi%2Fold"');
    expect(wordsOf(view)).toContain('1 part is left out of the diagram');
  });

  it('links to each approved feature', () => {
    // Arrange
    const features = [
      part('feature:orders', {kind: 'feature', name: 'Orders'}),
    ];

    // Act
    const markup = markupOf({features});

    // Assert
    expect(markup).toContain('href="#/architecture/feature%3Aorders"');
  });

  it('says that no explanation is written, with the command that starts one', () => {
    // Arrange
    const explanation = null;

    // Act
    const words = wordsOf({explanation});

    // Assert
    expect(words).toContain('No explanation is written');
    expect(words).toContain('lilcaddie map propose explanation package:api');
  });

  it('labels what is measured with what is written, marking text that may be out of date', () => {
    // Arrange
    const explanation = {
      basis: 'written',
      text: 'It takes <b>orders</b>.',
      by: 'ada',
      approvedAt: '2026-12-21T10:00:00.000Z',
      outdated: true,
    } as const;

    // Act
    const markup = markupOf({explanation});

    // Assert
    expect(markup).toContain('It takes &lt;b&gt;orders&lt;/b&gt;.');
    expect(markup).toContain('>Measured<');
    expect(markup).toContain('>Written<');
    expect(markup).toContain('Possibly out of date');
  });

  it('says under a topic that nothing is known about it', () => {
    // Arrange
    const topics = [{topic: 'trust-boundaries', statements: []}] as const;

    // Act
    const words = wordsOf({topics: [...topics]});

    // Assert
    expect(words).toMatch(/Trust boundaries .*Nothing is known about this yet/);
  });

  it('shows the steps of a walkthrough in order, each a button', () => {
    // Arrange
    const walkthrough = {
      steps: [
        {part: 'module:api/src', text: 'An order arrives.'},
        {part: 'package:store', text: 'It is kept.'},
      ],
      outdated: false,
    };

    // Act
    const markup = markupOf({walkthrough});

    // Assert
    expect(markup).toMatch(
      /<button[^>]*>(?:(?!<\/button>).)*An order arrives\..*<button[^>]*>(?:(?!<\/button>).)*It is kept\./
    );
  });

  it('shows advice with its part, measurement and action', () => {
    // Arrange
    const advice = [
      {
        check: 'long-file',
        part: 'file:api/src/server.ts',
        measured: '900 lines.',
        action: 'Split it by what changes together.',
        dependents: 2,
      },
    ] as const;

    // Act
    const words = wordsOf({advice: [...advice]});

    // Assert
    expect(words).toContain('api/src/server.ts');
    expect(words).toContain('900 lines.');
    expect(words).toContain('Split it by what changes together.');
  });

  it('names the checks that found nothing where a part has no advice', () => {
    // Arrange
    const advice: ArchitectureView['advice'] = [];

    // Act
    const words = wordsOf({advice});

    // Assert
    expect(words).toContain(
      'Found nothing: circles, files too much depends on, long files, modules without tests'
    );
  });

  it('shows a broken rule with where it is written, where it is broken and that its result is out of date', () => {
    // Arrange
    const broken = rule({
      state: 'broken',
      judgedBy: 'lint',
      outdated: true,
      places: [{file: 'api/src/server.ts', line: 7}],
    });

    // Act
    const words = wordsOf({rules: [broken]});

    // Assert
    expect(words).toContain('docs/STANDARDS.md:12');
    expect(words).toContain('api/src/server.ts:7');
    expect(words).toContain('Broken');
    expect(words).toContain('Out of date');
  });

  it('labels an agent’s reading, and shows one that says met as not checked by a tool', () => {
    // Arrange
    const read = rule({judgedBy: 'agent', reading: 'I found no cast.'});

    // Act
    const words = wordsOf({rules: [read]});

    // Assert
    expect(words).toContain('Not checked by a tool');
    expect(words).toContain('An agent’s reading');
    expect(words).toContain('I found no cast.');
  });

  it('says which files it looked for where there is no rules file', () => {
    // Arrange
    const rulesFiles = {
      files: [],
      lookedFor: ['AGENTS.md', 'CLAUDE.md'],
      unread: [],
    };

    // Act
    const words = wordsOf({rulesFiles});

    // Assert
    expect(words).toContain('It looked for AGENTS.md, CLAUDE.md');
  });

  it('names a rules file it could not read, with the reason', () => {
    // Arrange
    const rulesFiles = {
      files: [],
      lookedFor: ['AGENTS.md'],
      unread: [{file: 'AGENTS.md', problem: 'It is larger than 512 KB.'}],
    };

    // Act
    const words = wordsOf({rulesFiles});

    // Assert
    expect(words).toContain('AGENTS.md');
    expect(words).toContain('It is larger than 512 KB.');
  });

  it('says how many proposals wait for a person', () => {
    // Arrange
    const waiting = 2;

    // Act
    const words = wordsOf({waiting});

    // Assert
    expect(words).toContain('2 proposals wait for you');
  });

  it('names the command that indexes a source that is not indexed', () => {
    // Arrange
    const answer = {state: 'unindexed', command: 'lilcaddie index'} as const;

    // Act
    const markup = renderToStaticMarkup(<ArchitectureShown answer={answer} />);

    // Assert
    expect(markup).toContain('lilcaddie index');
  });

  it('says that a part no longer exists, with a link to the application’s map', () => {
    // Arrange
    const answer = {
      state: 'missing',
      asked: 'module:gone',
      closest: [],
    } as const;

    // Act
    const markup = renderToStaticMarkup(<ArchitectureShown answer={answer} />);

    // Assert
    expect(markup).toContain('module:gone');
    expect(markup).toContain('href="#/architecture"');
  });
});

describe('a part on the diagram', () => {
  it('is a button the keyboard reaches, named with its broken rules', () => {
    // Arrange
    const shown = part('package:store', {broken: 2});

    // Act
    const markup = renderToStaticMarkup(
      <PartButton part={shown} highlighted={false} onOpen={() => undefined} />
    );

    // Assert
    expect(markup.slice(0, 7)).toBe('<button');
    expect(markup).toContain('store');
    expect(markup).toContain('2 broken rules');
  });

  it('is marked as current where a step of a walkthrough names it', () => {
    // Arrange
    const shown = part('package:store');

    // Act
    const markup = renderToStaticMarkup(
      <PartButton part={shown} highlighted onOpen={() => undefined} />
    );

    // Assert
    expect(markup).toContain('aria-current="step"');
  });
});

describe('a connection on the diagram', () => {
  it.each([
    [1, '1 file of api imports from store'],
    [4, '4 files of api import from store'],
  ])('made by %i says so', (files, words) => {
    // Arrange
    const names = {from: 'api', to: 'store'};

    // Act
    const said = connectionWords({...names, files});

    // Assert
    expect(said).toBe(words);
  });
});
