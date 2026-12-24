import {describe, expect, it} from 'vitest';

import {describeArchitecture} from './describe.js';
import {buildGraph, type Graph, type GraphInput} from './graph.js';
import {parsePart, type PartRef} from './parts.js';
import type {PackRule} from './rules.js';
import {
  architectureView,
  type ApprovedReading,
  type ArchitectureView,
  type ViewInput,
} from './view.js';

const APP: PartRef = {kind: 'app', name: ''};
const AT = '2026-12-22T10:00:00.000Z';

function source(
  path: string,
  language: GraphInput['files'][number]['language'] = 'typescript'
): GraphInput['files'][number] {
  return {path, language, size: 10, sha256: path};
}

/** Two packages: a file of the first imports one of the second. */
const SHOP = buildGraph({
  packages: [
    {name: '@shop/api', dir: 'api'},
    {name: '@shop/store', dir: 'store'},
  ],
  files: [source('api/server.ts'), source('store/db.ts')],
  imports: [{from: 'api/server.ts', to: 'store/db.ts'}],
  unresolved: [],
});

function view(
  more: Partial<ViewInput> = {},
  graph: Graph = SHOP
): ArchitectureView {
  const shown = architectureView({
    graph,
    part: APP,
    application: 'shop',
    profile: null,
    indexedAt: AT,
    notes: notes(),
    waiting: 0,
    rules: written([]),
    check: null,
    judging: null,
    lengths: {lines: new Map(), complete: true},
    ...more,
  });
  if (shown === null) throw new Error('there is no such part');
  return shown;
}

function partOf(id: string): PartRef {
  const part = parsePart(id);
  if (part === null) throw new Error(`${id} is no id of a part`);
  return part;
}

function notes(more: Partial<ViewInput['notes']> = {}): ViewInput['notes'] {
  return {
    explanations: new Map(),
    features: [],
    walkthrough: null,
    readings: new Map(),
    leftOut: 0,
    ...more,
  };
}

function rule(id: string, more: Partial<PackRule> = {}): PackRule {
  return {
    id,
    title: 'Parse it.',
    file: 'docs/STANDARDS.md',
    line: 3,
    enforcedBy: ['lint'],
    partly: false,
    restates: [],
    ...more,
  };
}

function written(
  rules: readonly PackRule[],
  packRules: readonly PackRule[] = []
): ViewInput['rules'] {
  return {
    files: ['docs/STANDARDS.md'],
    lookedFor: ['AGENTS.md'],
    unread: [],
    rules,
    packRules,
  };
}

function checked(
  more: Partial<NonNullable<ViewInput['check']>> = {}
): NonNullable<ViewInput['check']> {
  return {
    at: AT,
    commands: [{kind: 'lint', run: 'pnpm run lint', code: 0}],
    broken: [],
    met: [],
    source: 'x',
    outdated: false,
    ...more,
  };
}

function reading(
  verdict: ApprovedReading['verdict'],
  file: string | null = null
): ApprovedReading {
  return {
    text: 'I read it.',
    by: 'ada',
    approvedAt: AT,
    outdated: false,
    verdict,
    file,
    line: file === null ? null : 7,
  };
}

const LINT_BROKE_D1 = checked({
  commands: [{kind: 'lint', run: 'pnpm run lint', code: 1}],
  broken: [{rule: 'D1', file: 'api/server.ts', line: 4, by: 'lint'}],
});
const LINT_MET_D1 = checked({met: ['D1']});

const statementsOn = (
  shown: ArchitectureView,
  topic: string
): ArchitectureView['topics'][number]['statements'] | undefined =>
  shown.topics.find(one => one.topic === topic)?.statements;

describe('the state of a rule', () => {
  it.each([
    ['no check has run', {}, null, undefined, 'not-checked', null],
    ['its command passed', {}, LINT_MET_D1, undefined, 'met', 'lint'],
    ['its command names it', {}, LINT_BROKE_D1, undefined, 'broken', 'lint'],
    [
      'one of its two commands failed',
      {enforcedBy: ['lint', 'typecheck']},
      checked({
        commands: [
          {kind: 'lint', run: 'pnpm run lint', code: 0},
          {kind: 'typecheck', run: 'pnpm run typecheck', code: 2},
        ],
        met: ['D1'],
      }),
      undefined,
      'not-checked',
      null,
    ],
    [
      'its command passed and a review also enforces it',
      {partly: true},
      checked(),
      undefined,
      'not-checked',
      'lint',
    ],
    [
      'its command names it and a review also enforces it',
      {partly: true},
      LINT_BROKE_D1,
      undefined,
      'broken',
      'lint',
    ],
    [
      'its command failed without naming it and a review also enforces it',
      {partly: true},
      checked({commands: [{kind: 'lint', run: 'pnpm run lint', code: 1}]}),
      undefined,
      'not-checked',
      null,
    ],
    [
      'only an agent read it as broken',
      {},
      null,
      reading('broken'),
      'broken',
      'agent',
    ],
    [
      'only an agent read it as met',
      {},
      null,
      reading('met'),
      'not-checked',
      'agent',
    ],
    [
      'its command passed and an agent read it as broken',
      {},
      LINT_MET_D1,
      reading('broken'),
      'broken',
      'agent',
    ],
    [
      'its command passed and an agent read it as met',
      {},
      LINT_MET_D1,
      reading('met'),
      'met',
      'lint',
    ],
    [
      'its command names it and an agent read it as met',
      {},
      LINT_BROKE_D1,
      reading('met'),
      'broken',
      'lint',
    ],
  ] as const)('where %s', (_, more, check, approved, state, judgedBy) => {
    // Arrange
    const readings = new Map(
      approved === undefined ? [] : [['D1', approved] as const]
    );

    // Act
    const shown = view({
      rules: written([rule('D1', more)]),
      check,
      notes: notes({readings}),
    });

    // Assert
    expect(shown.rules).toMatchObject([{id: 'D1', state, judgedBy}]);
  });

  const PACK_STATES = [
    ['pass', 'met', true],
    ['fail', 'broken', true],
    ['unjudged', 'not-checked', true],
    ['not-applicable', 'not-checked', false],
  ] as const;

  it.each(PACK_STATES)(
    'of a rule pack, where the last standards gate says %s, is %s',
    (status, state) => {
      // Arrange
      const results = new Map([['orders.total', status]]);
      const rules = written([], [rule('orders.total', {enforcedBy: []})]);

      // Act
      const shown = view({rules, judging: {results, outdated: false}});

      // Assert
      expect(shown.rules).toMatchObject([
        {id: 'orders.total', state, judgedBy: 'rule-pack'},
      ]);
    }
  );

  it.each(PACK_STATES)(
    'says whether a rule the gate found %s (%s) applies: %s',
    (status, _, applies) => {
      // Arrange
      const results = new Map([['orders.total', status]]);
      const rules = written([], [rule('orders.total', {enforcedBy: []})]);

      // Act
      const shown = view({rules, judging: {results, outdated: false}});

      // Assert
      expect(shown.rules).toMatchObject([{id: 'orders.total', applies}]);
    }
  );

  it('applies where nothing has judged it', () => {
    // Arrange
    const rules = written([rule('D1')]);

    // Act
    const shown = view({rules});

    // Assert
    expect(shown.rules).toMatchObject([{id: 'D1', applies: true}]);
  });

  it('is out of date where the source changed since the check or the gate that gave it', () => {
    // Arrange
    const check = checked({met: ['D1'], outdated: true});
    const judging = {
      results: new Map([['orders.total', 'pass' as const]]),
      outdated: true,
    };

    // Act
    const shown = view({
      rules: written([rule('D1')], [rule('orders.total', {enforcedBy: []})]),
      check,
      judging,
    });

    // Assert
    expect(shown.rules.map(one => [one.id, one.state, one.outdated])).toEqual([
      ['D1', 'met', true],
      ['orders.total', 'met', true],
    ]);
  });
});

describe('the number of broken rules on a part', () => {
  it('is on every part that holds the file, the outside ones included', () => {
    // Arrange
    const input = {rules: written([rule('D1')]), check: LINT_BROKE_D1};

    // Act
    const shown = view({...input, part: {kind: 'package', name: 'store'}});

    // Assert
    expect(shown.part.broken).toBe(0);
    expect(shown.outside.map(one => [one.id, one.broken])).toEqual([
      ['package:api', 1],
    ]);
  });

  it('counts a rule whose id is written twice once', () => {
    // Arrange
    const rules = written([rule('D1', {line: 3}), rule('D1', {line: 9})]);

    // Act
    const shown = view({rules, check: LINT_BROKE_D1});

    // Assert
    expect(shown.rules.map(one => one.line)).toEqual([3, 9]);
    expect(shown.part.broken).toBe(1);
    expect(shown.parts.map(one => [one.id, one.broken])).toEqual([
      ['package:api', 1],
      ['package:store', 0],
    ]);
  });

  it('says how many of them only an agent’s reading calls broken', () => {
    // Arrange
    const readings = new Map([
      ['D1', reading('broken', 'api/server.ts')],
      ['D2', reading('broken', 'api/server.ts')],
    ]);

    // Act
    const shown = view({
      rules: written([rule('D1'), rule('D2', {line: 5}), rule('D2')]),
      check: LINT_BROKE_D1,
      notes: notes({readings}),
    });

    // Assert
    expect(
      shown.parts.map(one => [one.id, one.broken, one.brokenByReading])
    ).toEqual([
      ['package:api', 2, 1],
      ['package:store', 0, 0],
    ]);
  });
});

describe('the rules shown with a part', () => {
  it('are the ones broken inside it, with only the places inside it', () => {
    // Arrange
    const check = checked({
      broken: [
        {rule: 'D1', file: 'api/server.ts', line: 4, by: 'lint'},
        {rule: 'D1', file: 'store/db.ts', line: 8, by: 'lint'},
        {rule: 'D2', file: 'store/db.ts', line: 9, by: 'lint'},
      ],
    });

    // Act
    const shown = view({
      part: {kind: 'package', name: 'api'},
      rules: written([rule('D1'), rule('D2')]),
      check,
    });

    // Assert
    expect(shown.rules.map(one => [one.id, one.places])).toEqual([
      ['D1', [{file: 'api/server.ts', line: 4}]],
    ]);
  });
});

describe('what the map says of the rules as a whole', () => {
  it('is that none is checked, before any check has run', () => {
    // Arrange
    const rules = written([rule('D1'), rule('D2')]);

    // Act
    const shown = view({rules});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '2 rules, none checked yet'},
    ]);
  });

  it('counts each id once, by what the tools found', () => {
    // Arrange
    const rules = written([
      rule('D1', {line: 3}),
      rule('D1', {line: 9}),
      rule('D2'),
      rule('D3', {enforcedBy: []}),
    ]);
    const check = checked({
      broken: [{rule: 'D1', file: 'api/server.ts', line: 4, by: 'lint'}],
      met: ['D2'],
    });

    // Act
    const shown = view({rules, check});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '3 rules: 1 broken, 1 met, 1 not checked'},
    ]);
  });

  it('is measured by a standards gate alone too', () => {
    // Arrange
    const rules = written([], [rule('orders.total', {enforcedBy: []})]);
    const judging = {
      results: new Map([['orders.total', 'pass' as const]]),
      outdated: false,
    };

    // Act
    const shown = view({rules, judging});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '1 rule: 0 broken, 1 met, 0 not checked'},
    ]);
  });

  it.each([
    [['D1'], "1 broken by an agent's reading"],
    [['D1', 'D2', 'D3'], "3 broken by agents' readings"],
  ])('keeps what agents read apart, as written: %j', (ids, text) => {
    // Arrange
    const rules = written(['D1', 'D2', 'D3'].map(id => rule(id)));
    const readings = new Map(ids.map(id => [id, reading('broken')] as const));

    // Act
    const shown = view({rules, notes: notes({readings})});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '3 rules, none checked yet'},
      {basis: 'written', text},
    ]);
  });
});

describe('a part in a language whose imports are not followed', () => {
  const MIXED = buildGraph({
    packages: [
      {name: 'pay', dir: 'pay'},
      {name: 'web', dir: 'web'},
      {name: 'both', dir: 'both'},
    ],
    files: [
      source('pay/pay.go', 'go'),
      source('pay/card.go', 'go'),
      source('web/a.ts'),
      source('web/b.ts'),
      source('both/Money.cs', 'csharp'),
      source('both/c.ts'),
      source('both/d.go', 'go'),
    ],
    imports: [{from: 'web/a.ts', to: 'web/b.ts'}],
    unresolved: [
      {file: 'pay/pay.go', target: 'acme/bank'},
      {file: 'both/Money.cs', target: 'Acme.Bank'},
      {file: 'both/d.go', target: 'acme/bank'},
    ],
  });

  it('names the language, and claims nothing of what depends on what', () => {
    // Arrange
    const part: PartRef = {kind: 'package', name: 'pay'};

    // Act
    const shown = view({part}, MIXED);

    // Assert
    expect(shown.doubt).toMatchObject({languages: ['go']});
    expect(shown.facts).toEqual([
      {basis: 'measured', text: 'It holds 2 files.'},
    ]);
    expect(shown.clear).toEqual(['long-file']);
  });

  it('names each language in order, and keeps the counts where another language is followed', () => {
    // Arrange
    const part: PartRef = {kind: 'package', name: 'both'};
    const graph = buildGraph({
      packages: [
        {name: 'web', dir: 'web'},
        {name: 'both', dir: 'both'},
      ],
      files: [
        source('web/a.ts'),
        source('both/Money.cs', 'csharp'),
        source('both/c.ts'),
        source('both/d.go', 'go'),
      ],
      imports: [
        {from: 'web/a.ts', to: 'both/c.ts'},
        {from: 'both/c.ts', to: 'web/a.ts'},
      ],
      unresolved: [
        {file: 'both/Money.cs', target: 'Acme.Bank'},
        {file: 'both/d.go', target: 'acme/bank'},
      ],
    });

    // Act
    const shown = view({part}, graph);

    // Assert
    expect(shown.doubt).toMatchObject({languages: ['csharp', 'go']});
    expect(shown.facts.map(one => one.text)).toEqual([
      'It holds 3 files.',
      'It was found to depend on 1 package.',
      '1 package here was found to import it.',
    ]);
  });

  it('names each language in order, and claims no absence though another language is followed', () => {
    // Arrange
    const part: PartRef = {kind: 'package', name: 'both'};

    // Act
    const shown = view({part}, MIXED);

    // Assert
    expect(shown.doubt).toMatchObject({languages: ['csharp', 'go']});
    expect(shown.facts.map(one => one.text)).toEqual(['It holds 3 files.']);
  });

  it('does not mark a part that holds none of its files', () => {
    // Arrange
    const part: PartRef = {kind: 'package', name: 'web'};

    // Act
    const shown = view({part}, MIXED);

    // Assert
    expect(shown.doubt).toEqual({imports: 0, languages: [], unread: []});
  });
});

describe('the imports that lead to no indexed file', () => {
  it('are counted where they are relative, and not where they name a library', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source('src/a.py', 'python'), source('src/util/b.py', 'python')],
      imports: [],
      unresolved: [
        {file: 'src/a.py', target: '.'},
        {file: 'src/a.py', target: '.util'},
        {file: 'src/a.py', target: 'requests'},
      ],
    });

    // Act
    const shown = view({}, graph);

    // Assert
    expect(shown.doubt).toEqual({imports: 2, languages: [], unread: []});
  });

  it('are counted where they could be of a file here, those that are relative too', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source('src/a.ts'), source('src/b.ts')],
      imports: [],
      unresolved: [
        {file: 'src/a.ts', target: './gone.js'},
        {file: 'src/a.ts', target: '../gone.js'},
        {file: 'src/a.ts', target: 'zod'},
      ],
    });

    // Act
    const shown = view({}, graph);

    // Assert
    expect(shown.doubt).toEqual({imports: 3, languages: [], unread: []});
  });
});

describe('the check for long files', () => {
  it.each([
    [true, ['circle', 'hub', 'long-file']],
    [false, ['circle', 'hub']],
  ])(
    'found nothing only where every file was measured: %s',
    (complete, clear) => {
      // Arrange
      const lengths = {lines: new Map<string, number>(), complete};

      // Act
      const shown = view({lengths});

      // Assert
      expect(shown.clear).toEqual(clear);
    }
  );
});

describe('the command that starts an explanation', () => {
  it.each([
    ['src/a.ts', 'file:src/a.ts'],
    ['src/a b.ts', '"file:src/a b.ts"'],
    ["src/a'b.ts", '"file:src/a\'b.ts"'],
    ['src/$(id).ts', '"<id of this part>"'],
    ['src/`id`.ts', '"<id of this part>"'],
    ['src/a;id.ts', '"file:src/a;id.ts"'],
    ['src/%PATH%.ts', '"<id of this part>"'],
  ])('can be copied whole, a shell running nothing in %s', (name, word) => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source(name)],
      imports: [],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'file', name}}, graph);

    // Assert
    expect(shown.writeWith).toBe(
      `lilcaddie map propose explanation ${word} --text "<what it is for>"`
    );
  });
});

describe('the parts at the top of the map', () => {
  it.each([
    [[{name: '@shop/api', dir: 'api'}], true],
    [[], false],
  ])('are packages for %j: %s', (packages, packaged) => {
    // Arrange
    const graph = buildGraph({
      packages,
      files: [source('api/server.ts')],
      imports: [],
      unresolved: [],
    });

    // Act
    const shown = view({}, graph);

    // Assert
    expect(shown.packaged).toBe(packaged);
    expect(shown.parts.map(one => one.id)).toEqual(['package:api']);
  });
});

describe('the languages whose imports are not followed', () => {
  it.each([
    ['typescript', 'zod', []],
    ['tsx', 'react', []],
    ['javascript', 'zod', []],
    ['java', 'java.util.List', []],
    ['kotlin', 'kotlin.math.max', []],
    ['rust', 'serde::Serialize', ['rust']],
    ['zig', 'std', []],
    ['html', 'https://cdn.example.com/a.js', []],
    ['python', 'json', []],
    ['csharp', 'System.Text', ['csharp']],
    ['go', 'fmt', ['go']],
  ] as const)(
    'for a %s file that only imports %s from outside are %j',
    (language, target, unfollowed) => {
      // Arrange
      const graph = buildGraph({
        packages: [{name: 'shop', dir: '.'}],
        files: [source('src/a', language)],
        imports: [],
        unresolved: [{file: 'src/a', target}],
      });

      // Act
      const shown = view({}, graph);

      // Assert
      expect(shown.doubt).toMatchObject({languages: unfollowed});
    }
  );

  it('are named though no file of the part imports anything, where another part does', () => {
    // Arrange
    const graph = buildGraph({
      packages: [
        {name: 'pay', dir: 'pay'},
        {name: 'bank', dir: 'bank'},
      ],
      files: [source('pay/pay.go', 'go'), source('bank/bank.go', 'go')],
      imports: [],
      unresolved: [{file: 'bank/bank.go', target: 'fmt'}],
    });

    // Act
    const shown = view({part: {kind: 'package', name: 'pay'}}, graph);

    // Assert
    expect(shown.doubt).toMatchObject({languages: ['go']});
    expect(shown.facts.map(one => one.text)).toEqual(['It holds 1 file.']);
  });
});

describe('a package that holds no source files', () => {
  it('still says what it depends on', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'config', dir: 'config'}],
      files: [],
      imports: [],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'package', name: 'config'}}, graph);

    // Assert
    expect(shown.facts.map(one => one.text)).toEqual([
      'It holds 0 files.',
      'It was found to depend on 0 packages.',
      'No package here was found to import it.',
    ]);
  });
});

describe('the counts of the rules', () => {
  it('put each rule in one count only, so that they add up to the total', () => {
    // Arrange
    const rules = written([
      rule('D1'),
      rule('D2'),
      rule('D3'),
      rule('D4', {enforcedBy: []}),
      rule('D5', {enforcedBy: []}),
    ]);
    const check = checked({
      broken: [{rule: 'D1', file: 'api/server.ts', line: 4, by: 'lint'}],
      met: ['D2', 'D3'],
    });
    const readings = new Map([
      ['D1', reading('broken')],
      ['D3', reading('broken')],
      ['D4', reading('broken')],
    ]);

    // Act
    const shown = view({rules, check, notes: notes({readings})});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '5 rules: 1 broken, 1 met, 1 not checked'},
      {basis: 'written', text: "2 broken by agents' readings"},
    ]);
  });

  it('take an id as met where one of its two entries is met and the other is not checked', () => {
    // Arrange
    const rules = written([rule('D1', {enforcedBy: []}), rule('D1')]);

    // Act
    const shown = view({rules, check: LINT_MET_D1});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '1 rule: 0 broken, 1 met, 0 not checked'},
    ]);
  });

  it('take an id as broken where one of its two entries is broken and the other is met', () => {
    // Arrange
    const rules = written([rule('D1')], [rule('D1', {enforcedBy: []})]);
    const judging = {
      results: new Map([['D1', 'fail' as const]]),
      outdated: false,
    };

    // Act
    const shown = view({rules, check: LINT_MET_D1, judging});

    // Assert
    expect(statementsOn(shown, 'rules')).toEqual([
      {basis: 'measured', text: '1 rule: 1 broken, 0 met, 0 not checked'},
    ]);
  });
});

describe('the command that starts an explanation of a part with an unusual name', () => {
  it.each([
    ['an accented letter', 'src/café.ts', '"file:src/café.ts"'],
    [
      'brackets, as in the name of a route',
      'app/(shop)/[id]/page.tsx',
      '"file:app/(shop)/[id]/page.tsx"',
    ],
    ['an ampersand', 'src/a&b.ts', '"file:src/a&b.ts"'],
  ])('holds the id in double quotes for %s', (_, name, word) => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source(name)],
      imports: [],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'file', name}}, graph);

    // Assert
    expect(shown.writeWith).toBe(
      `lilcaddie map propose explanation ${word} --text "<what it is for>"`
    );
  });

  it.each([
    ['curly double quotes', 'src/a\u201d;echo PWNED1;#.ts'],
    ['an opening curly double quote', 'src/a\u201cb.ts'],
    ['a low curly double quote', 'src/a\u201eb.ts'],
    ['a curly single quote', 'src/a\u2019;echo PWNED1;#.ts'],
    ['a straight double quote', 'src/a";echo PWNED1;#.ts'],
    ['a straight quote beside a dollar sign', "src/a'$(id)'.ts"],
    ['a dollar sign with an ampersand', 'src/$&.ts'],
    ['a percent sign', 'src/100%.ts'],
    ['an exclamation mark', 'src/a!b.ts'],
    ['a backslash', 'src/a\\b.ts'],
    ['a line break', 'src/a\nb.ts'],
    ['a carriage return', 'src/a\rb.ts'],
    ['a pipe', 'src/a|b.ts'],
    ['an escape character', 'src/a\u001bb.ts'],
  ])('holds a placeholder and none of the name for %s', (_, name) => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source(name)],
      imports: [],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'file', name}}, graph);

    // Assert
    expect(shown.writeWith).toBe(
      'lilcaddie map propose explanation "<id of this part>" --text "<what it is for>"'
    );
  });
});

describe('a part in a language that another part shows is not followed', () => {
  /** `store` imports nothing; `api` imports it in Go, which no connection shows. */
  const GO_SHOP = buildGraph({
    packages: [
      {name: 'api', dir: 'api'},
      {name: 'store', dir: 'store'},
      {name: 'mixed', dir: 'mixed'},
    ],
    files: [
      source('api/main.go', 'go'),
      source('store/types.go', 'go'),
      source('mixed/a.ts'),
      source('mixed/b.go', 'go'),
    ],
    imports: [],
    unresolved: [{file: 'api/main.go', target: 'shop/store'}],
  });

  it.each([
    [{kind: 'package', name: 'store'} as const, ['It holds 1 file.']],
    [{kind: 'module', name: 'store'} as const, ['It holds 1 file.']],
    [{kind: 'file', name: 'store/types.go'} as const, []],
  ])(
    'names the language and does not say how many depend on it: %j',
    (part, facts) => {
      // Arrange
      const graph = GO_SHOP;

      // Act
      const shown = view({part}, graph);

      // Assert
      expect(shown.doubt).toMatchObject({languages: ['go']});
      expect(shown.facts.map(one => one.text)).toEqual(facts);
      expect(shown.clear).toEqual(['long-file']);
    }
  );

  it('names the language, and keeps the counts, where it also holds a file that is followed', () => {
    // Arrange
    const part: PartRef = {kind: 'package', name: 'mixed'};
    const graph = buildGraph({
      packages: [
        {name: 'api', dir: 'api'},
        {name: 'mixed', dir: 'mixed'},
      ],
      files: [
        source('api/main.go', 'go'),
        source('api/web.ts'),
        source('mixed/a.ts'),
        source('mixed/b.go', 'go'),
      ],
      imports: [
        {from: 'api/web.ts', to: 'mixed/a.ts'},
        {from: 'mixed/a.ts', to: 'api/web.ts'},
      ],
      unresolved: [{file: 'api/main.go', target: 'shop/store'}],
    });

    // Act
    const shown = view({part}, graph);

    // Assert
    expect(shown.doubt).toMatchObject({languages: ['go']});
    expect(shown.facts.map(one => one.text)).toEqual([
      'It holds 2 files.',
      'It was found to depend on 1 package.',
      '1 package here was found to import it.',
    ]);
  });

  it('names the language, and claims no absence, where it also holds a file that is followed', () => {
    // Arrange
    const part: PartRef = {kind: 'package', name: 'mixed'};

    // Act
    const shown = view({part}, GO_SHOP);

    // Assert
    expect(shown.doubt).toMatchObject({languages: ['go']});
    expect(shown.facts.map(one => one.text)).toEqual(['It holds 2 files.']);
  });

  it('keeps the counts where no file of the application imports anything in that language', () => {
    // Arrange
    const graph = buildGraph({
      packages: [
        {name: 'store', dir: 'store'},
        {name: 'web', dir: 'web'},
      ],
      files: [
        source('store/types.go', 'go'),
        source('store/db.ts'),
        source('web/a.ts'),
      ],
      imports: [
        {from: 'web/a.ts', to: 'store/db.ts'},
        {from: 'store/db.ts', to: 'web/a.ts'},
      ],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'package', name: 'store'}}, graph);

    // Assert
    expect(shown.doubt).toEqual({imports: 0, languages: ['go'], unread: []});
    expect(shown.facts.map(one => one.text)).toEqual([
      'It holds 2 files.',
      'It was found to depend on 1 package.',
      '1 package here was found to import it.',
    ]);
  });

  it('claims no absence where no file of the application imports anything in that language either', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'store', dir: 'store'}],
      files: [source('store/types.go', 'go')],
      imports: [],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'package', name: 'store'}}, graph);

    // Assert
    expect(shown.doubt).toEqual({imports: 0, languages: ['go'], unread: []});
    expect(shown.facts.map(one => one.text)).toEqual(['It holds 1 file.']);
  });
});

describe('an import that could lead to a file of the application', () => {
  it.each([
    ['./gone.js', 0],
    ['../gone.js', 0],
    ['@/orders/a', 1],
    ['~/orders/a', 1],
    ['#orders/a', 1],
    ['packages/store/db', 1],
    ['lib/orders', 1],
    ['jobs/nightly', 1],
    ['@orders/a', 1],
    ['$lib/a', 1],
    ['yup', 1],
    ['zod', 0],
    ['pg/lib/client', 0],
    ['@scope/kit', 0],
    ['node:fs', 0],
  ])('and leads to none is counted: %s, %i', (target, count) => {
    // Arrange
    const graph = buildGraph({
      packages: [
        {name: 'api', dir: 'packages/api'},
        {name: 'store', dir: 'packages/store'},
      ],
      files: [
        source('packages/api/lib/a.ts'),
        source('packages/store/jobs/b.ts'),
      ],
      imports: [],
      unresolved: [{file: 'packages/api/lib/a.ts', target}],
      dependencies: ['zod', 'pg', '@scope/kit'],
    });

    // Act
    const shown = view({}, graph);

    // Assert
    expect(shown.doubt).toEqual({imports: count, languages: [], unread: []});
  });
});

describe('the facts of a feature', () => {
  it('give the number of its files as written, and what was counted of its imports as measured', () => {
    // Arrange
    const features = [
      {slug: 'orders', name: 'Orders', files: ['api/server.ts']},
    ];

    // Act
    const shown = view({
      part: {kind: 'feature', name: 'orders'},
      notes: notes({features}),
    });

    // Assert
    expect(shown.facts).toEqual([
      {basis: 'written', text: 'It holds 1 file.'},
      {basis: 'measured', text: 'It was found to depend on 1 file.'},
      {basis: 'measured', text: 'No file here was found to import it.'},
    ]);
  });
});

describe('a rule whose text names a tool, after a check in which its command passed', () => {
  const ESLINT = {command: 'lint', name: 'eslint'} as const;
  const TSC = {command: 'typecheck', name: 'tsc'} as const;

  it('is not checked where the check did not record which tools it had not seen', () => {
    // Arrange
    const rules = written([rule('D1', {tools: [ESLINT]})]);

    // Act
    const shown = view({rules, check: LINT_MET_D1});

    // Assert
    expect(shown.rules).toMatchObject([
      {id: 'D1', state: 'not-checked', judgedBy: null},
    ]);
  });

  it('is met where the check saw the tool', () => {
    // Arrange
    const rules = written([rule('D1', {tools: [ESLINT]})]);
    const check = checked({
      commands: [{kind: 'lint', run: 'pnpm run lint', code: 0, unseen: []}],
      met: ['D1'],
    });

    // Act
    const shown = view({rules, check});

    // Assert
    expect(shown.rules).toMatchObject([
      {id: 'D1', state: 'met', judgedBy: 'lint'},
    ]);
  });

  it('is told by what its own kind of command did not run, whatever ran before that', () => {
    // Arrange
    const rules = written([
      rule('D1', {enforcedBy: ['typecheck'], tools: [TSC]}),
    ]);
    const check = checked({
      commands: [
        {kind: 'lint', run: 'pnpm run lint', code: 0, unseen: []},
        {kind: 'typecheck', run: 'pnpm run types', code: 0, unseen: ['tsc']},
      ],
    });

    // Act
    const shown = view({rules, check});

    // Assert
    expect(shown.rules).toMatchObject([
      {
        id: 'D1',
        state: 'not-checked',
        judgedBy: 'typecheck',
        unseenTools: [TSC],
      },
    ]);
  });
});

describe('the last check of the rules, in the text for an agent', () => {
  it('that ran no command is told as such, not as a time the rules were checked', () => {
    // Arrange
    const shown = view({
      rules: written([rule('D1', {enforcedBy: []})]),
      check: checked({commands: []}),
    });

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(text).toContain(
      'The last check, at 2026-12-22T10:00:00.000Z, ran no command: the project has none that a rule names.'
    );
    expect(text).not.toContain('last checked at');
  });

  it('that ran a command is told with its time', () => {
    // Arrange
    const shown = view({rules: written([rule('D1')]), check: LINT_MET_D1});

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(text).toContain(
      '- The rules were last checked at 2026-12-22T10:00:00.000Z.'
    );
    expect(text).not.toContain('ran no command');
  });
});

describe('what a person approved', () => {
  const EXPLANATION = {
    text: 'The api takes orders.',
    by: 'ada',
    approvedAt: AT,
    outdated: true,
  };

  it('is shown with the application: its explanation, features and walkthrough, with what waits and the time of the check', () => {
    // Arrange
    const walkthrough = {
      steps: [{part: 'package:api', text: 'It takes the order.'}],
      outdated: true,
    };
    const rules = {
      ...written([]),
      unread: [{file: 'CLAUDE.md', problem: 'it is not a file'}],
    };

    // Act
    const shown = view({
      rules,
      waiting: 3,
      check: checked(),
      notes: notes({
        explanations: new Map([['app', EXPLANATION]]),
        features: [{slug: 'orders', name: 'Orders', files: ['api/server.ts']}],
        walkthrough,
      }),
    });

    // Assert
    expect(shown.explanation).toEqual({basis: 'written', ...EXPLANATION});
    expect(shown.features).toEqual([
      {
        id: 'feature:orders',
        kind: 'feature',
        name: 'Orders',
        files: 1,
        dependsOn: 1,
        dependedOnBy: 0,
        drawn: true,
        certain: true,
        broken: 0,
        brokenByReading: 0,
      },
    ]);
    expect(shown.walkthrough).toEqual(walkthrough);
    expect(shown.rulesFiles.unread).toEqual(rules.unread);
    expect(shown.waiting).toBe(3);
    expect(shown.checkedAt).toBe('2026-12-22T10:00:00.000Z');
  });

  it('of one part is not shown with another', () => {
    // Arrange
    const explanations = new Map([
      ['app', EXPLANATION],
      ['package:api', EXPLANATION],
    ]);

    // Act
    const shown = view({
      part: {kind: 'package', name: 'store'},
      notes: notes({explanations}),
    });

    // Assert
    expect(shown.explanation).toBeNull();
  });

  it.each([
    [1, '1 approved text is left out: only the newest are shown.'],
    [3, '3 approved texts are left out: only the newest are shown.'],
  ])('and is left out is counted: %i', (leftOut, told) => {
    // Arrange
    const kept = notes({leftOut});

    // Act
    const shown = view({notes: kept});

    // Assert
    expect(shown.facts).toEqual([
      {basis: 'measured', text: 'It holds 2 files.'},
      {basis: 'measured', text: told},
    ]);
  });
});

describe('a rule whose result may be out of date', () => {
  it('is marked where a command found it broken before the source changed', () => {
    // Arrange
    const check = {...LINT_BROKE_D1, outdated: true};

    // Act
    const shown = view({rules: written([rule('D1')]), check});

    // Assert
    expect(shown.rules.map(one => [one.state, one.outdated])).toEqual([
      ['broken', true],
    ]);
  });

  it('is marked where the file an agent read has changed since, with what it wrote', () => {
    // Arrange
    const readings = new Map([
      ['D1', {...reading('broken', 'api/server.ts'), outdated: true}],
    ]);

    // Act
    const shown = view({
      rules: written([rule('D1')]),
      notes: notes({readings}),
    });

    // Assert
    expect(shown.rules).toMatchObject([
      {
        state: 'broken',
        judgedBy: 'agent',
        outdated: true,
        places: [{file: 'api/server.ts', line: 7}],
        reading: 'I read it.',
      },
    ]);
  });
});

describe('a rule that is not taken as met', () => {
  it.each([
    ['the check did not record it as met', checked({met: []})],
    [
      'the output of its command was cut',
      checked({
        commands: [
          {kind: 'lint', run: 'pnpm run lint', code: 0, problem: 'cut'},
        ],
        met: ['D1'],
      }),
    ],
  ])('is not checked, where %s', (_, check) => {
    // Arrange
    const rules = written([rule('D1')]);

    // Act
    const shown = view({rules, check});

    // Assert
    expect(shown.rules).toMatchObject([
      {id: 'D1', state: 'not-checked', judgedBy: null},
    ]);
  });

  it('keeps that a standards gate found it does not apply, though an agent read it as met', () => {
    // Arrange
    const rules = written([], [rule('orders.total', {enforcedBy: []})]);
    const judging = {
      results: new Map([['orders.total', 'not-applicable' as const]]),
      outdated: false,
    };
    const readings = new Map([['orders.total', reading('met')]]);

    // Act
    const shown = view({rules, judging, notes: notes({readings})});

    // Assert
    expect(shown.rules).toMatchObject([
      {
        id: 'orders.total',
        state: 'not-checked',
        judgedBy: 'rule-pack',
        applies: false,
      },
    ]);
  });
});

describe('what is said of the files that import a part', () => {
  /** `users` files of a package import `store/db.ts`; one of them has an import of `target`. */
  function used(users: number, target: string): Graph {
    const importers = Array.from({length: users}, (_, at) => `api/f${at}.ts`);
    return buildGraph({
      packages: [
        {name: 'api', dir: 'api'},
        {name: 'store', dir: 'store'},
      ],
      files: [
        source('api/main.ts'),
        ...importers.map(name => source(name)),
        source('store/db.ts'),
      ],
      imports: importers.map(from => ({from, to: 'store/db.ts'})),
      unresolved: [{file: 'api/main.ts', target}],
      dependencies: ['zod'],
    });
  }

  it.each([
    ['file:store/db.ts', 3, '3 files here were found to import it.'],
    ['file:store/db.ts', 1, '1 file here was found to import it.'],
    ['file:store/db.ts', 0, 'No file here was found to import it.'],
    ['module:store', 3, '1 module here was found to import it.'],
    ['module:store', 0, 'No module here was found to import it.'],
    ['package:store', 3, '1 package here was found to import it.'],
    ['package:store', 0, 'No package here was found to import it.'],
  ])('is, where nothing is in doubt, for %s with %i: %s', (id, users, told) => {
    // Arrange
    const part = partOf(id);

    // Act
    const shown = view({part}, used(users, 'zod'));

    // Assert
    expect(shown.facts).toContainEqual({basis: 'measured', text: told});
    expect(shown.doubt).toEqual({imports: 0, languages: [], unread: []});
  });

  it.each([
    ['file:store/db.ts', 3, ['3 files here were found to import it.']],
    ['file:store/db.ts', 0, []],
    ['module:store', 3, ['1 module here was found to import it.']],
    ['module:store', 0, []],
    ['package:store', 3, ['1 package here was found to import it.']],
    ['package:store', 0, []],
  ])(
    'is, where an import could lead to it, only what was found, for %s with %i: %j',
    (id, users, told) => {
      // Arrange
      const part = partOf(id);

      // Act
      const shown = view({part}, used(users, '@/store/db'));

      // Assert
      expect(
        shown.facts.map(one => one.text).filter(text => text.includes('import'))
      ).toEqual(told);
      expect(shown.doubt).toEqual({imports: 1, languages: [], unread: []});
    }
  );

  it('is of folders where the application has no packages', () => {
    // Arrange
    const graph = buildGraph({
      packages: [],
      files: [source('api/a.ts'), source('store/db.ts')],
      imports: [{from: 'api/a.ts', to: 'store/db.ts'}],
      unresolved: [],
    });

    // Act
    const shown = view({part: {kind: 'package', name: 'store'}}, graph);

    // Assert
    expect(shown.facts.map(one => one.text)).toContain(
      '1 folder here was found to import it.'
    );
  });
});

describe('the text for an agent, where an import could lead to a part nothing was found to use', () => {
  it('does not count that as 0 in the advice on it', () => {
    // Arrange
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source('src/a.ts'), source('lib/db.ts')],
      imports: [],
      unresolved: [{file: 'src/a.ts', target: '@/lib/db'}],
    });
    const lengths = {lines: new Map([['lib/db.ts', 900]]), complete: true};
    const part: PartRef = {kind: 'file', name: 'lib/db.ts'};

    // Act
    const text = describeArchitecture(view({part, lengths}, graph));

    // Assert
    expect(text).toContain('- file:lib/db.ts: 900 lines.');
    expect(text).not.toMatch(/\b0 files depend on it/);
  });
});

describe('the limits of the text for an agent', () => {
  it.each([
    [200, 'a'.repeat(200)],
    [201, `${'a'.repeat(168)}\n… [truncated 33 chars]`],
  ])(
    'give 200 characters of the name of the application at most: %i',
    (length, told) => {
      // Arrange
      const shown = view({application: 'a'.repeat(length)});

      // Act
      const text = describeArchitecture(shown);

      // Assert
      expect(
        text.startsWith(`# Architecture of ${told} — the application\n`)
      ).toBe(true);
    }
  );

  it('keep room for saying what is left out, where short entries would fill it', () => {
    // Arrange
    const names = Array.from({length: 35}, (_, at) => `m/f${at}.ts`);
    const graph = buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: names.map(name => source(name)),
      // Each imports every one after it.
      imports: names.flatMap((from, at) =>
        names.slice(at + 1).map(to => ({from, to}))
      ),
      unresolved: [],
    });
    const shown = view({part: {kind: 'module', name: 'm'}}, graph);

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(shown.connections).toHaveLength(595);
    expect(text.length).toBeLessThanOrEqual(20_000);
    expect(text).toMatch(
      /entries are left out, to keep this within 20,000 characters: \d+ under "Connections"\. Ask for one of the parts to see less at once\.$/
    );
  });
});

describe('the imports of the open part that could not be followed', () => {
  const WEB: PartRef = {kind: 'package', name: 'web'};

  /** `web` has an import of each of `targets`; `core` imports nothing. */
  function web(...targets: readonly string[]): Graph {
    return buildGraph({
      packages: [
        {name: '@acme/core', dir: 'core'},
        {name: '@acme/web', dir: 'web'},
      ],
      files: [source('core/a.ts'), source('web/b.ts'), source('web/c.ts')],
      imports: [],
      unresolved: targets.map(target => ({file: 'web/b.ts', target})),
      dependencies: ['zod'],
    });
  }

  it.each([
    [['@acme/core'], 1],
    [['@acme/core', '@acme/core/db', 'zod'], 2],
    [['@/a'], 1],
    [['@acme/web/c'], 0],
    [['zod', './gone.js', 'node:fs'], 0],
  ])(
    'are counted where they may lead to a file outside it: %j, %i',
    (targets, outgoing) => {
      // Arrange
      const graph = web(...targets);

      // Act
      const shown = view({part: WEB}, graph);

      // Assert
      expect(shown.outgoing).toBe(outgoing);
    }
  );

  it('are none for the application, which has nothing outside it', () => {
    // Arrange
    const graph = web('@acme/core', '@/a');

    // Act
    const shown = view({}, graph);

    // Assert
    expect(shown.outgoing).toBe(0);
    expect(shown.doubt).toEqual({imports: 2, languages: [], unread: []});
  });

  it('keep it from being said that it depends on nothing, and that it is in no circle', () => {
    // Arrange
    const graph = web('@acme/core');

    // Act
    const shown = view({part: WEB}, graph);

    // Assert
    expect(shown.doubt).toEqual({imports: 0, languages: [], unread: []});
    expect(shown.facts.map(one => one.text)).toEqual([
      'It holds 2 files.',
      'No package here was found to import it.',
    ]);
    expect(shown.clear).toEqual(['hub', 'long-file']);
    expect(shown.notJudged).toEqual(['circle']);
  });

  it('leave it said where they all lead outside the application', () => {
    // Arrange
    const graph = web('zod');

    // Act
    const shown = view({part: WEB}, graph);

    // Assert
    expect(shown.facts.map(one => one.text)).toEqual([
      'It holds 2 files.',
      'It was found to depend on 0 packages.',
      'No package here was found to import it.',
    ]);
    expect(shown.clear).toEqual(['circle', 'hub', 'long-file']);
    expect(shown.notJudged).toEqual([]);
  });

  it('make the counts of a feature the least there can be', () => {
    // Arrange
    const features = [
      {slug: 'in', name: 'In', files: ['core/a.ts']},
      {slug: 'out', name: 'Out', files: ['web/b.ts']},
      {slug: 'free', name: 'Free', files: ['web/c.ts']},
    ];

    // Act
    const shown = view({notes: notes({features})}, web('@acme/core'));

    // Assert
    expect(shown.features.map(one => [one.id, one.certain])).toEqual([
      ['feature:in', false],
      ['feature:out', false],
      ['feature:free', true],
    ]);
  });
});

describe('the checks not judged on the page of a file', () => {
  const FILE: PartRef = {kind: 'file', name: 'lib/db.ts'};

  function used(target: string): Graph {
    return buildGraph({
      packages: [{name: 'shop', dir: '.'}],
      files: [source('src/a.ts'), source('lib/db.ts')],
      imports: [],
      unresolved: [{file: 'src/a.ts', target}],
      dependencies: ['zod'],
    });
  }

  it.each([
    ['@/lib/db', ['long-file'], ['hub']],
    ['zod', ['hub', 'long-file'], []],
  ])(
    'are those that doubt kept from it, not those that judge no file: %s, %j, %j',
    (target, clear, notJudged) => {
      // Arrange
      const graph = used(target);

      // Act
      const shown = view({part: FILE}, graph);

      // Assert
      expect(shown.clear).toEqual(clear);
      expect(shown.notJudged).toEqual(notJudged);
    }
  );

  it('hold the one for long files where its length could not be measured', () => {
    // Arrange
    const lengths = {lines: new Map<string, number>(), complete: false};

    // Act
    const shown = view({part: FILE, lengths}, used('zod'));

    // Assert
    expect(shown.clear).toEqual(['hub']);
    expect(shown.notJudged).toEqual(['long-file']);
  });
});

describe('the state of each of very many rules', () => {
  const COUNT = 15_000;
  /** New texts each time, as the ids of a check are read from the record and those of rules from their files. */
  const idsAnew = (): string[] =>
    Array.from(
      {length: COUNT},
      (_, index) => `AGENTS.md#${'never-cast-'.repeat(7)}${10_001 + index}`
    );
  const ids = idsAnew();

  it.each([
    [
      'met by a command',
      checked({met: ids}),
      {state: 'met', judgedBy: 'lint', places: []},
    ],
    [
      'broken',
      checked({
        commands: [{kind: 'lint', run: 'pnpm run lint', code: 1}],
        broken: ids.map(id => ({
          rule: id,
          file: 'api/server.ts',
          line: 4,
          by: 'lint',
        })),
      }),
      {
        state: 'broken',
        judgedBy: 'lint',
        places: [{file: 'api/server.ts', line: 4}],
      },
    ],
    [
      'named at no place that could be read',
      checked({
        commands: [{kind: 'lint', run: 'pnpm run lint', code: 1, named: ids}],
        named: ids,
      }),
      {state: 'not-checked', judgedBy: 'lint', named: true, places: []},
    ],
  ] as const)(
    'is found in no long time where all are %s',
    (_, check, expected) => {
      // Arrange
      const rules = written(idsAnew().map(id => rule(id)));
      const began = performance.now();

      // Act
      const shown = view({rules, check});

      // Assert
      expect(performance.now() - began).toBeLessThan(1_000);
      expect(shown.rules).toHaveLength(COUNT);
      expect(shown.rules[0]).toMatchObject({id: ids[0], ...expected});
      expect(shown.rules.at(-1)).toMatchObject({
        id: ids.at(-1),
        ...expected,
      });
    }
  );
});

describe('a rule that a command found broken more than once', () => {
  it('has all its places in the order they were found, by the command that found the first', () => {
    // Arrange
    const check = checked({
      commands: [
        {kind: 'lint', run: 'pnpm run lint', code: 1},
        {kind: 'typecheck', run: 'pnpm run typecheck', code: 1},
      ],
      broken: [
        {rule: 'D1', file: 'store/db.ts', line: 9, by: 'typecheck'},
        {rule: 'D2', file: 'store/db.ts', line: 1, by: 'lint'},
        {rule: 'D1', file: 'api/server.ts', line: 4, by: 'lint'},
      ],
    });

    // Act
    const shown = view({rules: written([rule('D1')]), check});

    // Assert
    expect(shown.rules[0]).toMatchObject({
      state: 'broken',
      judgedBy: 'typecheck',
      places: [
        {file: 'store/db.ts', line: 9},
        {file: 'api/server.ts', line: 4},
      ],
    });
  });
});
