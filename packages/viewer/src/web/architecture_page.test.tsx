import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {architectureSchema, type ArchitectureView} from '../api.js';
import {PageDocument, PageEvent, type PageNode} from '../testing/page.js';
import {PartButton, connectionWords} from './architecture_diagram.js';
import {ActingProvider} from './acting.js';
import {ArchitectureArea, ArchitectureShown} from './architecture_page.js';
import {RulesPanel, WalkthroughPanel} from './architecture_panels.js';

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
    certain: true,
    broken: 0,
    brokenByReading: 0,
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
    applies: true,
    outdated: false,
    places: [],
    restates: [],
    reading: null,
    ...more,
  };
}

const VIEW = {
  state: 'part',
  application: 'shop',
  packaged: true,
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
  doubt: {imports: 0, languages: [], unread: []},
  outgoing: 0,
  notJudged: [],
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
} satisfies ArchitectureView;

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

/** The words in each `div` of some markup that has this role and holds no other `div`. */
function announcedIn(markup: string, role: string): readonly string[] {
  return [
    ...markup.matchAll(
      // The role is written in the tests of this file.
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      new RegExp(`<div role="${role}"[^>]*>((?:(?!</?div).)*)</div>`, 'g')
    ),
  ].map(([, words = '']) => plain(words).trim());
}

/** The words of some markup, with every apostrophe written the same way. */
function plain(markup: string): string {
  return markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|’/g, "'")
    .replace(/\s+/g, ' ');
}

/** The markup of one card on the diagram, or nothing where it is not drawn. */
function cardOf(markup: string, id: string): string | undefined {
  return markup
    .split('class="react-flow__node ')
    .slice(1)
    .map(card => card.split('class="react-flow__panel')[0] ?? '')
    .find(card => card.includes(`data-id="${id}"`));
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

  it('draws the mark of text that may be out of date in the colour of a caution', () => {
    // Arrange
    const explanation = {
      basis: 'written',
      text: 'It takes orders.',
      by: 'ada',
      approvedAt: '2026-12-21T10:00:00.000Z',
      outdated: true,
    } as const;

    // Act
    const markup = markupOf({explanation});

    // Assert
    const [before = ''] = markup.split('>Possibly out of date<');
    expect(before.slice(before.lastIndexOf('data-slot="badge"'))).toContain(
      'text-caution-strong'
    );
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

describe('proposals that wait for a person', () => {
  it.each([
    [
      1,
      '1 proposal waits for you. What it says shows here once you approve it.',
    ],
    [
      2,
      '2 proposals wait for you. What they say shows here once you approve them.',
    ],
  ])('are counted with what approving does, here %i', (waiting, told) => {
    // Arrange
    const view = {waiting};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain(told);
  });

  it('are listed by the command the page names, and not by the Inbox', () => {
    // Arrange
    const view = {waiting: 1};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toMatch(/<code[^>]*>lilcaddie map proposals<\/code>/);
    expect(markup).not.toContain('href="#/inbox"');
  });

  const PROPOSALS = [
    {
      id: 'd_1',
      subject: 'explanation of app',
      text: 'It is a shop.\n\nIt takes orders.',
      createdAt: '2026-12-28T10:00:00.000Z',
    },
  ];

  it('are listed in full on the application’s page, as checked by nobody', () => {
    // Arrange
    const view = {waiting: 1, proposals: PROPOSALS};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain('Read and decide (1)');
    expect(words).toContain('Explanation of app');
    expect(words).toContain('checked by nobody yet');
    expect(words).toContain('It is a shop. It takes orders.');
  });

  it('have an Approve and a Reject button where the viewer acts', () => {
    // Arrange
    const acting = {
      view: {enabled: true, passphrase: false, trust: null},
      done: () => undefined,
      held: () => [],
    };

    // Act
    const markup = renderToStaticMarkup(
      <ActingProvider value={acting}>
        <ArchitectureShown
          answer={{...VIEW, waiting: 1, proposals: PROPOSALS}}
        />
      </ActingProvider>
    );

    // Assert
    expect(markup).toMatch(/<button[^>]*>Approve<\/button>/);
    expect(markup).toMatch(/<button[^>]*>Reject<\/button>/);
  });

  it('have only commands where the viewer is read-only', () => {
    // Arrange
    const view = {waiting: 1, proposals: PROPOSALS};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toContain('lilcaddie approve d_1');
    expect(markup).toContain('lilcaddie reject d_1');
    expect(markup).not.toMatch(/<button[^>]*>Approve<\/button>/);
  });

  it('are said to be more than are listed where the list is cut', () => {
    // Arrange
    const view = {waiting: 3, proposals: PROPOSALS};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain('2 more wait');
  });

  it('are linked from the page of a part, which does not list them', () => {
    // Arrange
    const view = {waiting: 1};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(plain(markup)).toContain(
      "Read what waits on the application's page"
    );
    expect(markup).toContain('href="#/architecture"');
  });

  it('are not mentioned where there are none', () => {
    // Arrange
    const view = {waiting: 0};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).not.toContain('for you');
    expect(words).not.toContain('lilcaddie map proposals');
  });
});

describe('what is measured and what is written', () => {
  it('label each fact about a part as measured', () => {
    // Arrange
    const facts = [
      {basis: 'measured', text: 'It holds 3 files.'},
      {basis: 'measured', text: 'It was found to depend on 1 package.'},
    ] as const;

    // Act
    const words = wordsOf({facts: [...facts]});

    // Assert
    expect(words).toContain(
      'Measured It holds 3 files. Measured It was found to depend on 1 package.'
    );
  });

  it('label an explanation as written', () => {
    // Arrange
    const explanation = {
      basis: 'written',
      text: 'It takes orders.',
      by: 'ada',
      approvedAt: '2026-12-21T10:00:00.000Z',
      outdated: false,
    } as const;

    // Act
    const words = wordsOf({explanation});

    // Assert
    expect(words).toContain('Written It takes orders.');
    expect(words).not.toContain('Possibly out of date');
  });

  it('label the files of a feature as written, and its connections as measured', () => {
    // Arrange
    const feature = {
      part: part('feature:orders', {kind: 'feature', name: 'Orders'}),
      parts: [part('file:api/src/orders.ts', {kind: 'file'})],
      outside: [],
      connections: [],
    };

    // Act
    const words = wordsOf(feature);

    // Assert
    expect(words).toContain('The files that carry it Written');
    expect(words).toContain('Connections are measured.');
  });

  it('label the modules of a package as measured', () => {
    // Arrange
    const view = {};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain('Its modules Measured');
    expect(words).not.toContain('Connections are measured.');
  });

  it('never tell a rule only an agent’s reading calls broken as one a tool found', () => {
    // Arrange
    const parts = [
      part('module:api/src', {
        kind: 'module',
        broken: 1,
        brokenByReading: 1,
      }),
    ];

    // Act
    const words = plain(markupOf({parts}));

    // Assert
    expect(words).toContain("1 broken by an agent's reading");
    expect(words).not.toContain('1 broken rule');
  });
});

describe('the lists under the diagram', () => {
  it('link to an outside part, and name each connection with the files that make it', () => {
    // Arrange
    const view = {};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toMatch(
      /href="#\/architecture\/package%3Astore"[^>]*>store</
    );
    expect(markup).toMatch(
      /<li[^>]*>4 files of api\/src import from store<\/li>/
    );
  });

  it.each([
    [40, '40 imports could not be followed, so connections may be missing.'],
    [1, '1 import could not be followed, so connections may be missing.'],
  ])(
    'say how many relative imports lead to no indexed file, here %i',
    (imports, told) => {
      // Arrange
      const view = {doubt: {imports, languages: [], unread: []}};

      // Act
      const words = wordsOf(view);

      // Assert
      expect(words).toContain(told);
    }
  );

  it('say nothing of imports where every one was followed', () => {
    // Arrange
    const view = {doubt: {imports: 0, languages: [], unread: []}};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).not.toContain('could not be followed');
    expect(words).not.toContain('cannot be followed');
    expect(words).not.toContain('may be missing');
  });

  it.each([
    [
      ['go'],
      'What uses what in Go cannot be followed fully, so connections may be missing.',
    ],
    [
      ['csharp', 'go'],
      'What uses what in C#, Go cannot be followed fully, so connections may be missing.',
    ],
  ] as const)('say that imports in %j are not followed', (languages, told) => {
    // Arrange
    const view = {doubt: {imports: 0, languages: [...languages], unread: []}};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain(told);
  });
});

describe('the languages of a part whose connections cannot be followed', () => {
  it.each([
    ['typescript', 'TypeScript'],
    ['tsx', 'TSX'],
    ['javascript', 'JavaScript'],
    ['java', 'Java'],
    ['kotlin', 'Kotlin'],
    ['csharp', 'C#'],
    ['rust', 'Rust'],
    ['zig', 'Zig'],
    ['html', 'HTML'],
    ['python', 'Python'],
    ['go', 'Go'],
  ] as const)('are told by their own names, %s as %s', (language, name) => {
    // Arrange
    const view = {doubt: {imports: 0, languages: [language], unread: []}};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain(
      `What uses what in ${name} cannot be followed fully, so connections may be missing.`
    );
  });
});

describe('the files that are not read, though they could import a part', () => {
  it.each([
    [['Vue files'], 'Vue files are not read, so connections may be missing.'],
    [
      ['Vue files', 'Svelte files', 'files past the first 50,000'],
      'Vue files, Svelte files, files past the first 50,000 are not read, so connections may be missing.',
    ],
  ])('are named once on the page of that part, here %j', (unread, told) => {
    // Arrange
    const view = {doubt: {imports: 0, languages: [], unread}};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words.split(told)).toHaveLength(2);
    expect(words.split('may be missing')).toHaveLength(2);
  });

  it('are told beside the imports and the languages that cannot be followed', () => {
    // Arrange
    const view: Partial<ArchitectureView> = {
      doubt: {imports: 2, languages: ['go'], unread: ['Vue files']},
    };

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain(
      '2 imports could not be followed, so connections may be missing. What uses what in Go cannot be followed fully, so connections may be missing. Vue files are not read, so connections may be missing.'
    );
  });
});

describe('what a listed part that is certain is connected to', () => {
  it.each([
    [0, 0, 'found to depend on nothing · none found to depend on it'],
    [0, 1, 'found to depend on nothing · 1 depends on it'],
    [1, 0, 'depends on 1 · none found to depend on it'],
    [2, 2, 'depends on 2 · 2 depend on it'],
  ])(
    'is told as what was found, where it depends on %i and %i on it',
    (dependsOn, dependedOnBy, told) => {
      // Arrange
      const parts = [
        part('module:api/src', {kind: 'module', dependsOn, dependedOnBy}),
      ];

      // Act
      const words = wordsOf({parts, outside: []});

      // Assert
      expect(words).toContain(`Module · 3 files · ${told} `);
    }
  );
});

describe('what the page takes from the viewer', () => {
  it('keeps the files that are not read, and that the output names a rule', () => {
    // Arrange
    const sent = {
      ...VIEW,
      doubt: {imports: 0, languages: [], unread: ['Vue files']},
      rules: [{...rule({judgedBy: 'lint'}), named: true}],
    };

    // Act
    const taken = architectureSchema.parse(sent);

    // Assert
    expect(taken).toEqual(sent);
  });

  it('is refused where it does not say which files are not read', () => {
    // Arrange
    const sent = {...VIEW, doubt: {imports: 0, languages: []}};

    // Act
    const {error} = architectureSchema.safeParse(sent);

    // Assert
    expect(error?.issues.map(({path}) => path)).toEqual([['doubt', 'unread']]);
  });
});

describe('what an import that was not followed could hide', () => {
  const doubt: ArchitectureView['doubt'] = {
    imports: 12,
    languages: ['csharp', 'rust'],
    unread: [],
  };
  const COUNTED =
    '12 imports could not be followed, so connections may be missing.';
  const NEVER_WHOLE =
    'What uses what in C#, Rust cannot be followed fully, so connections may be missing.';

  /** How often the page says `told`. */
  const times = (words: string, told: string): number =>
    words.split(told).length - 1;

  it('is told once on the page, beside what is measured, written and advised', () => {
    // Arrange
    const view: Partial<ArchitectureView> = {
      doubt,
      notJudged: ['circle', 'hub', 'untested'],
      clear: ['long-file'],
    };

    // Act
    const words = wordsOf(view);

    // Assert
    expect(times(words, COUNTED)).toBe(1);
    expect(times(words, NEVER_WHOLE)).toBe(1);
    expect(times(words, 'may be missing')).toBe(2);
  });

  it('leaves the checks it could mislead not judged, which is said once and with the reason', () => {
    // Arrange
    const notJudged: ArchitectureView['notJudged'] = [
      'circle',
      'hub',
      'untested',
    ];

    // Act
    const words = wordsOf({doubt, notJudged, clear: ['long-file']});

    // Assert
    expect(
      times(
        words,
        'Not judged: circles, files too much depends on, modules without tests. Something that could not be read or followed could hide it.'
      )
    ).toBe(1);
    expect(times(words, 'Not judged')).toBe(1);
    expect(words).toContain('Found nothing: long files');
    expect(words).not.toContain('Could not be judged here');
    expect(words).not.toMatch(/Found nothing: (?:(?!Not judged)[^.])*circles/);
  });

  it('is given as the reason in the same words where it is only files that are not read', () => {
    // Arrange
    const view: Partial<ArchitectureView> = {
      doubt: {imports: 0, languages: [], unread: ['Vue files']},
      notJudged: ['untested'],
      clear: [],
    };

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain(
      'Not judged: modules without tests. Something that could not be read or followed could hide it.'
    );
    expect(words).not.toContain('imports could not be followed');
  });

  it('leaves every check judged where there is nothing it could hide', () => {
    // Arrange
    const notJudged: ArchitectureView['notJudged'] = [];

    // Act
    const words = wordsOf({notJudged});

    // Assert
    expect(words).not.toContain('Not judged');
    expect(words).toContain(
      'Found nothing: circles, files too much depends on, long files, modules without tests'
    );
  });

  it('makes the counts of a listed part that is not certain the fewest there are', () => {
    // Arrange
    const parts = [
      part('module:api/src', {
        kind: 'module',
        dependsOn: 3,
        dependedOnBy: 2,
        certain: false,
      }),
    ];

    // Act
    const words = wordsOf({parts, outside: []});

    // Assert
    expect(words).toContain('depends on at least 3');
    expect(words).toContain('depended on by at least 2');
    expect(words).not.toContain('depends on 3');
    expect(words).not.toContain('2 depend on it');
  });

  it('keeps the page from saying that nothing depends on a listed part that is not certain', () => {
    // Arrange
    const parts = [
      part('module:api/src', {
        kind: 'module',
        dependsOn: 0,
        dependedOnBy: 0,
        certain: false,
      }),
    ];

    // Act
    const words = wordsOf({parts, outside: []});

    // Assert
    expect(words).toContain('Module · 3 files');
    expect(words).not.toContain('depends on 0');
    expect(words).not.toContain('0 depend on it');
  });

  it.each([
    [
      2,
      '2 of its own imports could not be followed, so it may use more than is shown.',
    ],
    [
      1,
      '1 of its own imports could not be followed, so it may use more than is shown.',
    ],
  ])(
    'is told once of what the open part itself uses, here by %i of its imports',
    (outgoing, told) => {
      // Arrange
      const view = {outgoing};

      // Act
      const words = wordsOf(view);

      // Assert
      expect(times(words, told)).toBe(1);
      expect(words).not.toContain('may be missing');
    }
  );

  it('is not told of what the open part itself uses where all of it was followed', () => {
    // Arrange
    const view = {outgoing: 0};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).not.toContain('of its own imports');
    expect(words).not.toContain('it may use more');
  });

  it('is counted in imports, and not in relative ones, since others are among them', () => {
    // Arrange
    const view = {doubt: {imports: 3, languages: [], unread: []}};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toContain(
      '3 imports could not be followed, so connections may be missing.'
    );
    expect(words).not.toContain('relative import');
  });

  it('is no reason to doubt the counts of a listed part that is certain', () => {
    // Arrange
    const parts = [part('module:api/src', {kind: 'module', dependedOnBy: 0})];

    // Act
    const words = wordsOf({parts, doubt});

    // Assert
    expect(words).toContain('none found to depend on it');
    expect(words).not.toContain('at least');
  });

  it('keeps a piece of advice from saying that no file depends on its part', () => {
    // Arrange
    const advice: ArchitectureView['advice'] = [
      {
        check: 'long-file',
        part: 'file:api/src/server.ts',
        measured: '900 lines.',
        action: 'Split it by what changes together.',
        dependents: 0,
      },
    ];

    // Act
    const words = wordsOf({advice, clear: [], doubt});

    // Assert
    expect(words).toContain('900 lines.');
    expect(words).not.toContain('0 files depend on it');
  });
});

describe('the advice for a part', () => {
  /** The advice to split so many files, each with a name of its own. */
  const toSplit = (count: number): ArchitectureView['advice'] =>
    Array.from({length: count}, (_, index) => ({
      check: 'long-file',
      part: `file:api/src/f${index + 1}.ts`,
      measured: '900 lines.',
      action: 'Split it.',
      dependents: 0,
    }));

  /** The names in the list of advice, and those in what is folded away below it. */
  function advised(count: number): {
    readonly shown: readonly string[];
    readonly folded: readonly string[];
    readonly more: string | undefined;
  } {
    const markup = markupOf({advice: toSplit(count), clear: []});
    const panel = markup
      .slice(markup.indexOf('Where to improve it'))
      .split('<section')[0];
    const [list = '', ...details] = (panel ?? '').split('<details');
    const names = (of: string): readonly string[] =>
      [...of.matchAll(/>api\/src\/(f\d+\.ts)</g)].map(([, name = '']) => name);
    const [, summary] =
      /<summary[^>]*>(.*?)<\/summary>/.exec(details.join('')) ?? [];
    return {
      shown: names(list),
      folded: names(details.join('')),
      more: summary === undefined ? undefined : plain(summary).trim(),
    };
  }

  const FIVE = ['f1.ts', 'f2.ts', 'f3.ts', 'f4.ts', 'f5.ts'];

  it.each([
    [5, {shown: FIVE, folded: [], more: undefined}],
    [6, {shown: FIVE, folded: ['f6.ts'], more: '› 1 more'}],
  ])(
    'is five pieces at first, with the others folded away, of %i',
    (count, expected) => {
      // Arrange
      const given = count;

      // Act
      const found = advised(given);

      // Assert
      expect(found).toEqual(expected);
    }
  );
});

describe('an explanation that may be out of date', () => {
  it.each([
    [true, 1],
    [false, 0],
  ])(
    'comes with the command that has a new one proposed, where that it is outdated is %s',
    (outdated, times) => {
      // Arrange
      const explanation = {
        basis: 'written',
        text: 'It takes orders.',
        by: 'ada',
        approvedAt: '2026-12-21T10:00:00.000Z',
        outdated,
      } as const;

      // Act
      const words = wordsOf({explanation});

      // Assert
      expect(
        words.split(
          'A file it describes has changed since. An agent proposes a new one with this command:'
        )
      ).toHaveLength(times + 1);
      expect(
        words.split('lilcaddie map propose explanation package:api')
      ).toHaveLength(times + 1);
    }
  );
});

describe('the time at which the source was indexed', () => {
  it('is told at the foot of the page', () => {
    // Arrange: 10:00 on 22 June is in June and in 2026 wherever the page is read.
    const indexedAt = '2026-06-22T10:00:00.000Z';

    // Act
    const words = wordsOf({indexedAt});

    // Assert
    expect(words).toMatch(
      /The source was last indexed on [^<]{0,40}2026[^<]{0,20}\. This page does not index it\./
    );
    expect(words).not.toContain('It is not known when');
  });

  it('is said not to be known where it is not', () => {
    // Arrange
    const indexedAt = null;

    // Act
    const words = wordsOf({indexedAt});

    // Assert
    expect(words).toContain(
      'It is not known when the source was last indexed. This page does not index it.'
    );
  });
});

describe('the last check of the rules', () => {
  const checkedAt = '2026-12-22T10:00:00.000Z';

  it('that ran no command says so, with the reason', () => {
    // Arrange
    const view = {checkedAt, ranNoCommand: true};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words).toMatch(
      /The last check, at [^;]{1,60}, ran no command: the project has none that a rule names\./
    );
    expect(words).not.toContain('Last checked with');
    expect(words).not.toContain('never been checked');
  });

  it.each([[false], [undefined]])(
    'that ran the project’s own commands says when, where the record of none is %s',
    ranNoCommand => {
      // Arrange
      const view = {
        checkedAt,
        ...(ranNoCommand === undefined ? {} : {ranNoCommand}),
      };

      // Act
      const words = wordsOf(view);

      // Assert
      expect(words).toContain(
        'Last checked with the project’s own commands on '
      );
      expect(words).not.toContain('ran no command');
    }
  );
});

describe('the parts of an application', () => {
  it.each([
    [false, 'Its folders', 'Folder · 1 file', 'Its packages', 'Package · '],
    [true, 'Its packages', 'Package · 1 file', 'Its folders', 'Folder · '],
  ])(
    'are told as what they are where it is %s that it has packages',
    (packaged, title, size, otherTitle, otherSize) => {
      // Arrange
      const view = {
        packaged,
        part: part('app', {kind: 'app', name: 'Application'}),
        path: [{id: 'app', name: 'Application'}],
        parts: [part('package:api', {files: 1})],
        outside: [],
        connections: [],
      };

      // Act
      const words = wordsOf(view);

      // Assert
      expect(words).toContain(title);
      expect(words).toContain(size);
      expect(words).not.toContain(otherTitle);
      expect(words).not.toContain(otherSize);
    }
  );
});

describe('the links of the page', () => {
  it('mark the last step of the path as the part that is open', () => {
    // Arrange
    const view = {};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toMatch(
      /<a href="#\/architecture\/package%3Aapi" aria-current="page"[^>]*>api<\/a>/
    );
    expect(markup).not.toMatch(
      /<a href="#\/architecture" aria-current="page"[^>]*>/
    );
  });

  it('lead from a piece of advice to its part', () => {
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
    const markup = markupOf({advice: [...advice]});

    // Assert
    expect(markup).toMatch(
      /href="#\/architecture\/file%3Aapi%2Fsrc%2Fserver\.ts"[^>]*>api\/src\/server\.ts</
    );
  });

  it('lead from a part with no broken rule to every rule of the application', () => {
    // Arrange
    const rules: ArchitectureView['rules'] = [];

    // Act
    const markup = markupOf({rules});

    // Assert
    expect(markup).toMatch(
      /href="#\/architecture"[^>]*>See every rule of the application</
    );
  });

  it('lead from a part that no longer exists to those with the closest names', () => {
    // Arrange
    const answer = {
      state: 'missing',
      asked: 'module:api/scr',
      closest: ['module:api/src'],
    } as const;

    // Act
    const markup = renderToStaticMarkup(<ArchitectureShown answer={answer} />);

    // Assert
    expect(markup).toMatch(
      /href="#\/architecture\/module%3Aapi%2Fsrc"[^>]*>module:api\/src</
    );
  });
});

describe('a rule a standards gate judged', () => {
  it('reads as one that does not apply where the gate found so', () => {
    // Arrange
    const judged = rule({
      state: 'not-checked',
      judgedBy: 'rule-pack',
      applies: false,
    });

    // Act
    const words = wordsOf({rules: [judged]});

    // Assert
    expect(words).toContain('Does not apply');
    expect(words).not.toContain('Not judged by');
  });

  it('reads as not judged where the gate could not judge it', () => {
    // Arrange
    const judged = rule({
      state: 'not-checked',
      judgedBy: 'rule-pack',
      applies: true,
    });

    // Act
    const words = wordsOf({rules: [judged]});

    // Assert
    expect(words).toContain('Not judged by the last standards gate.');
    expect(words).not.toContain('Does not apply');
  });

  it('says that the gate does not record where it is broken', () => {
    // Arrange
    const judged = rule({state: 'broken', judgedBy: 'rule-pack'});

    // Act
    const words = wordsOf({rules: [judged]});

    // Assert
    expect(words).toContain('The gate does not record where.');
  });

  it('is the only one said to have no place on record', () => {
    // Arrange
    const judged = rule({
      state: 'broken',
      judgedBy: 'lint',
      places: [{file: 'api/src/server.ts', line: 7}],
    });

    // Act
    const words = wordsOf({rules: [judged]});

    // Assert
    expect(words).not.toContain('The gate does not record where.');
  });
});

describe('a rule something else enforces too', () => {
  it.each([
    [
      'lint',
      'Lint found nothing. Its text names something else that enforces it too, so it does not count as met.',
    ],
    [
      'typecheck',
      'Type checking found nothing. Its text names something else that enforces it too, so it does not count as met.',
    ],
  ] as const)(
    'is told as not met by %s alone, which found nothing',
    (judgedBy, told) => {
      // Arrange
      const partly = rule({state: 'not-checked', judgedBy});

      // Act
      const words = wordsOf({rules: [partly]});

      // Assert
      expect(words).toContain(told);
      expect(words).not.toContain('Not judged by');
    }
  );

  it('is told apart from a rule nothing has judged', () => {
    // Arrange
    const unjudged = rule({state: 'not-checked', judgedBy: null});

    // Act
    const words = wordsOf({rules: [unjudged]});

    // Assert
    expect(words).toContain('Not checked');
    expect(words).not.toContain('found nothing. Its text');
  });
});

describe('a rule the output of a command names, though not where it is broken', () => {
  it.each([
    [
      'lint',
      'Lint names it in its output, but where could not be read, so it counts as neither broken nor met.',
    ],
    [
      'typecheck',
      'Type checking names it in its output, but where could not be read, so it counts as neither broken nor met.',
    ],
  ] as const)('is told as neither broken nor met by %s', (judgedBy, told) => {
    // Arrange
    const named = {
      ...rule({state: 'not-checked', judgedBy}),
      named: true as const,
    };

    // Act
    const words = wordsOf({rules: [named]});

    // Assert
    expect(words).toContain(told);
    expect(words).toContain('Not checked: 1 rule');
    expect(words).not.toContain('found nothing');
  });
});

describe('a rule whose text names a tool that its command was not seen to run', () => {
  it.each(['lint', 'typecheck'] as const)(
    'is told with that tool, and not as met, by %s',
    judgedBy => {
      // Arrange
      const unproven = {
        ...rule({state: 'not-checked', judgedBy}),
        unseenTools: [{command: judgedBy, name: 'clippy'}],
      };

      // Act
      const words = wordsOf({rules: [unproven]});

      // Assert
      expect(words).toContain(
        `clippy was not seen among what the ${judgedBy} command runs`
      );
      expect(words).toContain('Not checked: 1 rule');
      expect(words).not.toContain('found nothing');
    }
  );
});

describe('a rule that is met', () => {
  it.each([
    ['lint', 'Lint found nothing against it.'],
    ['typecheck', 'Type checking found nothing against it.'],
  ] as const)('says what that rests on, here %s', (judgedBy, told) => {
    // Arrange
    const met = rule({state: 'met', judgedBy});

    // Act
    const words = wordsOf({rules: [met]});

    // Assert
    expect(words).toContain(told);
    expect(words).not.toContain('Checked by');
  });
});

describe('the rules the page lists', () => {
  it('come with the forms they are read from', () => {
    // Arrange
    const rules = [rule({})];

    // Act
    const words = wordsOf({rules});

    // Assert
    expect(words).toContain(
      'Read from headings and bold words that begin with an id, and from list items that require something.'
    );
  });
});

describe('a closed list of rules', () => {
  let area: PageNode;
  let root: Root;

  beforeEach(() => {
    const page = new PageDocument();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', {
      document: page,
      HTMLIFrameElement: vi.fn(),
    });
    area = page.body.appendChild(page.createElement('div'));
    const place: unknown = area;
    root = createRoot(place as Element);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
      await Promise.resolve();
    });
    vi.unstubAllGlobals();
  });

  /** Shows one broken rule, and as many met and as many not checked as `closed` says. */
  async function show(closed: number): Promise<void> {
    const many = (more: Partial<RuleView>) =>
      Array.from({length: closed}, (_, index) =>
        rule({id: `R${index + 1}`, ...more})
      );
    const rules = [
      rule({title: 'Is broken', state: 'broken', judgedBy: 'lint'}),
      ...many({title: 'Is met', state: 'met', judgedBy: 'lint'}),
      ...many({title: 'Is not checked'}),
    ];
    await act(async () => {
      root.render(<RulesPanel view={{...VIEW, rules}} />);
      await Promise.resolve();
    });
  }

  /** How many rules of each kind are built, open to be read or not. */
  const built = () =>
    ['Is broken', 'Is met', 'Is not checked'].map(
      title => area.textContent.split(title).length - 1
    );

  /** Opens the list with this summary as a browser does: it tells of the click, opens the list, then tells of that. */
  async function open(summary: string): Promise<void> {
    const list = area
      .all(node => node.nodeName === 'DETAILS')
      .find(node => node.textContent.includes(summary));
    const line = list?.all(node => node.nodeName === 'SUMMARY')[0];
    if (list === undefined || line === undefined) {
      throw new Error(`No list is called "${summary}".`);
    }
    await act(async () => {
      line.dispatchEvent(new PageEvent('click', line));
      Object.assign(list, {open: true});
      list.setAttribute('open', '');
      list.dispatchEvent(
        Object.assign(new PageEvent('toggle', list), {
          oldState: 'closed',
          newState: 'open',
        })
      );
      await Promise.resolve();
    });
  }

  it('of 100 has its rules built at once', async () => {
    // Arrange
    const closed = 100;

    // Act
    await show(closed);

    // Assert
    expect(built()).toEqual([1, 100, 100]);
  });

  it('of 101 is named with how many it holds, and none of its rules is built', async () => {
    // Arrange
    const closed = 101;

    // Act
    await show(closed);

    // Assert
    expect(area.textContent).toContain('Met: 101 rules');
    expect(area.textContent).toContain('Not checked: 101 rules');
    expect(built()).toEqual([1, 0, 0]);
  });

  it('of 101 has its rules built once it is opened, and those of another closed one are not', async () => {
    // Arrange
    await show(101);

    // Act
    await open('Met: 101 rules');

    // Assert
    expect(built()).toEqual([1, 101, 0]);
  });
});

describe('the page of a file', () => {
  it('draws the open file as the current part and not as a button, unlike the files it is connected to', () => {
    // Arrange
    const open = part('file:api/src/orders.ts', {kind: 'file', files: 1});
    const view = {
      part: open,
      parts: [open],
      outside: [part('file:api/src/server.ts', {kind: 'file', files: 1})],
      connections: [
        {
          from: 'file:api/src/server.ts',
          to: 'file:api/src/orders.ts',
          files: 1,
        },
      ],
    };

    // Act
    const markup = markupOf(view);

    // Assert
    const current = cardOf(markup, 'file:api/src/orders.ts');
    expect(plain(current ?? '')).toContain('orders.ts');
    expect(current).not.toContain('<button');
    expect(cardOf(markup, 'file:api/src/server.ts')).toContain('<button');
  });
});

describe('the steps of a walkthrough', () => {
  it('keep the place that announces the chosen one on the page before any is chosen', () => {
    // Arrange
    const walkthrough = {
      steps: [{part: 'module:api/src', text: 'An order arrives.'}],
      outdated: false,
    };

    // Act
    const markup = markupOf({walkthrough});

    // Assert
    const panel = markup.slice(markup.indexOf('How it works, step by step'));
    const [live] = /<[a-z]+ [^>]*aria-live="polite"[^>]*>/.exec(panel) ?? [];
    expect(live).toBeDefined();
    expect(live).not.toMatch(/\bhidden\b/);
  });
});

describe('the chosen step of a walkthrough', () => {
  it.each([
    [
      'that is drawn is highlighted',
      'package:api',
      'app',
      'api is highlighted on the diagram.',
    ],
    [
      'inside a card has that card highlighted',
      'module:api/src',
      'app',
      'api/src is inside api, which is highlighted on the diagram.',
    ],
    [
      'that is open is the part being looked at',
      'module:api/src',
      'module:api/src',
      'api/src is the part you are looking at.',
    ],
  ])('%s, with no link', (_name, named, open, told) => {
    // Arrange
    const walkthrough = {
      steps: [{part: named, text: 'An order arrives.'}],
      outdated: false,
    };
    const parts =
      open === 'app'
        ? [{id: 'package:api', drawn: true}]
        : [{id: 'file:api/src/orders.ts', drawn: true}];

    // Act
    const markup = renderToStaticMarkup(
      <WalkthroughPanel
        walkthrough={walkthrough}
        chosen={0}
        onChoose={() => undefined}
        open={open}
        parts={parts}
        nameOf={id => id.slice(id.indexOf(':') + 1)}
      />
    );

    // Assert
    expect(plain(markup)).toContain(told);
    expect(markup).not.toContain('<a ');
  });

  it.each([
    ['on another level', []],
    ['in a card left out', [{id: 'package:api', drawn: false}]],
  ])('%s is said not to be on the diagram, with a link to it', (_name, own) => {
    // Arrange
    const walkthrough = {
      steps: [{part: 'module:api/src', text: 'An order arrives.'}],
      outdated: false,
    };
    const parts = [{id: 'package:store', drawn: true}, ...own];

    // Act
    const markup = renderToStaticMarkup(
      <WalkthroughPanel
        walkthrough={walkthrough}
        chosen={0}
        onChoose={() => undefined}
        open="app"
        parts={parts}
        nameOf={id => id.slice(id.indexOf(':') + 1)}
      />
    );

    // Assert
    expect(plain(markup)).toContain('api/src is not on this diagram. Open it');
    expect(markup).toMatch(
      /<a href="#\/architecture\/module%3Aapi%2Fsrc"[^>]*>Open it<\/a>/
    );
  });

  it('is the only one told, though another step names a part that is drawn', () => {
    // Arrange
    const walkthrough = {
      steps: [
        {part: 'package:store', text: 'It is kept.'},
        {part: 'package:api', text: 'An order arrives.'},
      ],
      outdated: false,
    };

    // Act
    const markup = renderToStaticMarkup(
      <WalkthroughPanel
        walkthrough={walkthrough}
        chosen={1}
        onChoose={() => undefined}
        open="app"
        parts={[
          {id: 'package:api', drawn: true},
          {id: 'package:store', drawn: true},
        ]}
        nameOf={id => id.slice(id.indexOf(':') + 1)}
      />
    );

    // Assert
    const words = plain(markup);
    expect(words).toContain('api is highlighted on the diagram.');
    expect(words).not.toContain('store is highlighted');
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

  it.each([
    [2, 0, ['2 broken rules'], ['reading']],
    [1, 1, ["1 broken by an agent's reading"], ['broken rule']],
    [2, 1, ['1 broken rule', "1 broken by an agent's reading"], ['2 broken']],
    [2, 2, ["2 broken by agents' readings"], ['broken rule']],
    [0, 0, [], ['broken']],
  ])(
    'with %i rules broken, %i of them by a reading, says which is which',
    (broken, brokenByReading, said, unsaid) => {
      // Arrange
      const shown = part('package:store', {broken, brokenByReading});

      // Act
      const markup = renderToStaticMarkup(
        <PartButton part={shown} highlighted={false} onOpen={() => undefined} />
      );

      // Assert
      const words = plain(markup);
      for (const one of said) expect(words).toContain(one);
      for (const one of unsaid) expect(words).not.toContain(one);
    }
  );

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

describe('a part that is being opened', () => {
  const RETRY = />Try again</;
  const LATE = 'The architecture did not arrive within 30 seconds.';

  function areaOf(more: {
    readonly shown?: boolean;
    readonly problem?: string;
    readonly opening?: boolean;
  }): string {
    return renderToStaticMarkup(
      <ArchitectureArea
        part="package:api"
        watched={{
          answer: more.shown === true ? VIEW : null,
          problem: more.problem ?? null,
          opening: more.opening ?? false,
          askAgain: () => undefined,
        }}
      />
    );
  }

  it('is said to be read while nothing is known yet', () => {
    // Arrange
    const waiting = {opening: true};

    // Act
    const markup = areaOf(waiting);

    // Assert
    expect(plain(markup)).toContain('Reading the architecture…');
    expect(markup).not.toMatch(RETRY);
  });

  it('leaves the part before it on the page, and says that another is opening', () => {
    // Arrange
    const moving = {shown: true, opening: true};

    // Act
    const markup = areaOf(moving);

    // Assert
    expect(markup).toContain('data-id="module:api/src"');
    expect(announcedIn(markup, 'status')).toContain('Opening the part…');
    expect(markup).toContain('aria-busy="true"');
  });

  it('that did not arrive says why, and offers to ask again', () => {
    // Arrange
    const failed = {problem: LATE};

    // Act
    const markup = areaOf(failed);

    // Assert
    expect(plain(markup)).toContain(LATE);
    expect(announcedIn(markup, 'alert')).toEqual([`${LATE} Try again`]);
    expect(plain(markup)).not.toContain('Nothing to show');
    expect(markup).toMatch(RETRY);
  });

  it('that did not arrive leaves the part before it on the page', () => {
    // Arrange
    const failed = {shown: true, problem: LATE};

    // Act
    const markup = areaOf(failed);

    // Assert
    expect(plain(markup)).toContain(LATE);
    expect(markup).toMatch(RETRY);
    expect(markup).toContain('data-id="module:api/src"');
  });

  it('says nothing of opening once it is there', () => {
    // Arrange
    const there = {shown: true};

    // Act
    const markup = areaOf(there);

    // Assert
    expect(plain(markup)).not.toContain('Opening the part…');
    expect(markup).not.toMatch(RETRY);
  });
});

describe('what a person is told in words', () => {
  it('names the diagram by the part that is open', () => {
    // Arrange
    const view = {};

    // Act
    const markup = markupOf(view);

    // Assert
    expect(markup).toContain(
      'aria-label="api: its parts, and what imports from what"'
    );
  });

  it('marks in the list only the part that is left out of the diagram', () => {
    // Arrange
    const parts = [
      part('module:api/src', {kind: 'module'}),
      part('module:api/old', {kind: 'module', drawn: false}),
    ];

    // Act
    const words = wordsOf({parts, outside: [], connections: []});

    // Assert
    expect(words).toMatch(/api\/old Left out of the diagram/);
    expect(words.match(/Left out of the diagram/g)).toHaveLength(1);
  });

  it('gives the broken rules of a part that is only in the list', () => {
    // Arrange
    const parts = [
      part('module:api/src', {kind: 'module'}),
      part('module:api/old', {kind: 'module', drawn: false, broken: 2}),
    ];

    // Act
    const words = wordsOf({parts, outside: [], connections: []});

    // Assert
    expect(words).toContain('api/old 2 broken rules Left out of the diagram');
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    'says of a walkthrough that it may be out of date only where it may: %s',
    (outdated, times) => {
      // Arrange
      const steps = [{part: 'module:api/src', text: 'An order arrives.'}];

      // Act
      const words = wordsOf({walkthrough: {steps, outdated}});

      // Assert
      expect(words.split('Possibly out of date')).toHaveLength(times + 1);
    }
  );

  it('says which rules a rule repeats', () => {
    // Arrange
    const repeating = rule({restates: ['R-17', 'N1']});

    // Act
    const words = wordsOf({rules: [repeating]});

    // Assert
    expect(words).toContain('Repeats R-17, N1.');
  });

  it('says that the command did not name the place where a rule is broken', () => {
    // Arrange
    const broken = rule({
      state: 'broken',
      judgedBy: 'lint',
      places: [{file: null, line: null}],
    });

    // Act
    const words = wordsOf({rules: [broken]});

    // Assert
    expect(words).toContain('Broken at a place the command did not name');
  });

  it('says that a person approved an explanation where their name is not known', () => {
    // Arrange
    const explanation = {
      basis: 'written',
      text: 'It takes orders.',
      by: null,
      approvedAt: '2026-12-21T10:00:00.000Z',
      outdated: false,
    } as const;

    // Act
    const words = wordsOf({explanation});

    // Assert
    expect(words).toContain('Approved by a person on');
  });
});

describe('what sets one thing apart from another', () => {
  it.each([
    [1, '900 lines. 1 file depends on it.'],
    [12, '900 lines. 12 files depend on it.'],
  ])(
    'says how many files depend on what a piece of advice names: %i',
    (dependents, expected) => {
      // Arrange
      const advice: ArchitectureView['advice'] = [
        {
          check: 'long-file',
          part: 'file:api/src/server.ts',
          measured: '900 lines.',
          action: 'Split it.',
          dependents,
        },
      ];

      // Act
      const words = wordsOf({advice, clear: []});

      // Assert
      expect(words).toContain(expected);
    }
  );

  it('says on the card of the open part that it is open', () => {
    // Arrange
    const open = part('file:api/src/server.ts', {kind: 'file'});

    // Act
    const markup = markupOf({
      part: open,
      parts: [open],
      connections: [{from: open.id, to: 'package:store', files: 1}],
    });

    // Assert
    expect(plain(cardOf(markup, open.id) ?? '')).toContain('Open now');
    expect(plain(cardOf(markup, 'package:store') ?? '')).not.toContain(
      'Open now'
    );
  });

  it.each([
    [[part('package:store')], 1],
    [[], 0],
  ])('explains a dashed card only where there is one', (outside, times) => {
    // Arrange
    const view = {outside, connections: []};

    // Act
    const words = wordsOf(view);

    // Assert
    expect(words.split('A dashed card marked “Outside”')).toHaveLength(
      times + 1
    );
  });

  it.each([
    [5, []],
    [6, ['a6.ts:6']],
  ])(
    'shows the first five places where a rule is broken, and folds the others: %i',
    (count, folded) => {
      // Arrange
      const places = Array.from({length: count}, (_, index) => ({
        file: `a${index + 1}.ts`,
        line: index + 1,
      }));

      // Act
      const markup = markupOf({
        rules: [rule({state: 'broken', judgedBy: 'lint', places})],
      });

      // Assert
      const [, below = ''] = markup.split(/1 more place(?!s)/);
      expect(
        [...below.matchAll(/a\d\.ts:\d/g)].map(([place]) => place)
      ).toEqual(folded);
      expect(plain(markup)).toContain('a5.ts:5');
    }
  );

  it.each([
    ['Met', {state: 'met', judgedBy: 'lint'}, 'text-proceed-strong'],
    ['Not checked', {state: 'not-checked'}, 'text-secondary-foreground'],
    [
      'Out of date',
      {state: 'met', judgedBy: 'lint', outdated: true},
      'text-caution-strong',
    ],
  ] as const)(
    'draws the mark of any other state of a rule in a colour of its own: %s',
    (words, state, colour) => {
      // Arrange
      const rules = [rule(state)];

      // Act
      const markup = markupOf({rules});

      // Assert
      const [before = ''] = markup.split(`>${words}<`);
      expect(before.slice(before.lastIndexOf('data-slot="badge"'))).toContain(
        colour
      );
    }
  );

  it('draws the mark of a broken rule in the colour of a danger', () => {
    // Arrange
    const rules = [rule({state: 'broken', judgedBy: 'lint'})];

    // Act
    const markup = markupOf({rules});

    // Assert
    const [before = ''] = markup.split('>Broken<');
    expect(before.slice(before.lastIndexOf('data-slot="badge"'))).toContain(
      'text-danger-strong'
    );
  });
});

describe('the focus when a part arrives', () => {
  let page: PageDocument;
  let area: PageNode;
  let goTo: PageNode;
  let root: Root;

  beforeEach(() => {
    page = new PageDocument();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', {
      document: page,
      HTMLIFrameElement: vi.fn(),
    });
    area = page.body.appendChild(page.createElement('div'));
    goTo = page.body.appendChild(page.createElement('input'));
    const place: unknown = area;
    root = createRoot(place as Element);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
      await Promise.resolve();
    });
    vi.unstubAllGlobals();
  });

  /** Shows the page with `asked` asked for while `there` is the part that arrived last. */
  async function show(
    asked: string,
    there: string | null,
    closest: readonly string[] = []
  ): Promise<void> {
    await act(async () => {
      root.render(
        <ArchitectureArea
          part={asked}
          watched={{
            answer:
              there === null
                ? null
                : {state: 'missing', asked: there, closest: [...closest]},
            problem: null,
            opening: asked !== there,
            askAgain: () => undefined,
          }}
        />
      );
      await Promise.resolve();
    });
  }

  const linkTo = (part: string): PageNode | undefined =>
    area.all(
      node =>
        node.attributes.get('href') ===
        `#/architecture/${encodeURIComponent(part)}`
    )[0];

  const TITLE = 'This part no longer exists';

  it('goes to the title of the part where it is on the page itself', async () => {
    // Arrange
    await show('module:api', 'module:api');
    await show('module:store', 'module:api');

    // Act
    await show('module:store', 'module:store');

    // Assert
    expect(page.activeElement?.textContent).toBe(TITLE);
    expect(area.textContent).toContain('module:store');
  });

  it('goes to the title of the part where nothing has it', async () => {
    // Arrange
    await show('module:api', 'module:api');
    await show('module:store', 'module:api');
    page.activeElement = null;

    // Act
    await show('module:store', 'module:store');

    // Assert
    expect(page.activeElement).not.toBeNull();
    expect(page.activeElement).toMatchObject({textContent: TITLE});
  });

  it('goes to the title of the part from the link that opened it', async () => {
    // Arrange
    await show('module:api', 'module:api', ['module:store']);
    linkTo('module:store')?.focus();
    const before = page.activeElement?.textContent;
    await show('module:store', 'module:api', ['module:store']);

    // Act
    await show('module:store', 'module:store');

    // Assert
    expect(before).toBe('module:store');
    expect(page.activeElement?.textContent).toBe(TITLE);
  });

  it('goes to the title of the part from the area around it, where “Try again” leaves it', async () => {
    // Arrange
    await show('module:api', 'module:api');
    await show('module:store', 'module:api');
    const around = area.all(() => true)[0];
    around?.focus();
    const before = page.activeElement;

    // Act
    await show('module:store', 'module:store');

    // Assert
    expect(before === around && before !== page.body).toBe(true);
    expect(page.activeElement?.textContent).toBe(TITLE);
  });

  it('stays where the person has gone since, as in the open “Go to” box', async () => {
    // Arrange
    await show('module:api', 'module:api');
    await show('module:store', 'module:api');
    goTo.focus();

    // Act
    await show('module:store', 'module:store');

    // Assert
    expect(area.textContent).toContain('module:store');
    expect(page.activeElement === goTo).toBe(true);
  });

  it('stays on the page itself when the architecture is opened', async () => {
    // Arrange
    await show('module:api', null);

    // Act
    await show('module:api', 'module:api');

    // Assert
    expect(area.textContent).toContain(TITLE);
    expect(page.activeElement === page.body).toBe(true);
  });

  it('stays on a link of the part when that part is read again', async () => {
    // Arrange
    await show('module:api', 'module:api');
    await show('module:store', 'module:store', ['module:web']);
    linkTo('module:web')?.focus();

    // Act
    await show('module:store', 'module:store', ['module:web', 'module:cli']);

    // Assert
    expect(area.textContent).toContain('module:cli');
    expect(page.activeElement?.textContent).toBe('module:web');
  });
});
