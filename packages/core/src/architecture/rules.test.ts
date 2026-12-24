import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {sha256} from '@lilcaddie/shared';
import {writeFixture} from '@lilcaddie/testing';

import {readProjectPacks} from '../standards/project.js';
import {parseRules, readPackRules, readRules} from './rules.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-rules-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe('the rules in a file', () => {
  it('are read from headings that begin with an id, each with its line', () => {
    // Arrange
    const text = [
      '# Standards',
      '',
      '### D1 — Parse outside data',
      '',
      'Never cast it.',
      '',
      '_Enforced by: **lint** (`[D1]`); **review**._',
      '',
      '### N2 — Say what happened',
      '',
      '_Enforced by: **review**._',
    ].join('\n');

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toEqual([
      {
        id: 'D1',
        title: 'Parse outside data',
        file: 'docs/STANDARDS.md',
        line: 3,
        enforcedBy: ['lint'],
        partly: true,
        restates: [],
      },
      {
        id: 'N2',
        title: 'Say what happened',
        file: 'docs/STANDARDS.md',
        line: 9,
        enforcedBy: [],
        partly: false,
        restates: [],
      },
    ]);
  });

  it('are read from list items that begin with an id in bold', () => {
    // Arrange
    const text = '- **R-1** Call `status` first,\n  in every session.\n';

    // Act
    const rules = parseRules('conventions.md', text);

    // Assert
    expect(rules).toMatchObject([
      {
        id: 'R-1',
        title: 'Call `status` first, in every session.',
        line: 1,
      },
    ]);
  });

  it('are read from plain list items that require something, with the rules they restate', () => {
    // Arrange
    const text = [
      '# Agents',
      '',
      '1. **Never switch off a check.** Fix the code. (N1, R-5)',
      '- You must ask before you publish.',
      '- The parser lives in `src/parse.ts`.',
    ].join('\n');

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules.map(rule => [rule.id, rule.line, rule.restates])).toEqual([
      ['AGENTS.md#never-switch-off-a-check', 3, ['N1', 'R-5']],
      ['AGENTS.md#you-must-ask-before-you-publish', 4, []],
    ]);
  });

  it('are not read from examples in a code block', () => {
    // Arrange
    const text = '```md\n- You must not see this.\n### X1 — Nor this\n```\n';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules).toEqual([]);
  });

  it('name the typecheck where the compiler enforces them', () => {
    // Arrange
    const text =
      '### G1 — Named exports\n\n_Enforced by: **tsc**, **lint**._\n';

    // Act
    const [rule] = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rule?.enforcedBy).toEqual(['lint', 'typecheck']);
  });

  it('are none in an empty file', () => {
    // Arrange
    const text = '';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules).toEqual([]);
  });

  it('are all read, however many there are', () => {
    // Arrange
    const text = Array.from(
      {length: 1_200},
      (_, index) => `- **R-${index + 1}** Rule ${index + 1}.`
    ).join('\n');

    // Act
    const rules = parseRules('conventions.md', text);

    // Assert
    expect(rules).toHaveLength(1_200);
  });
});

describe('the rules files of a project', () => {
  it('are the agent instruction files with the standards documents they name', () => {
    // Arrange
    writeFixture(
      root,
      'AGENTS.md',
      'Read `docs/ENGINEERING.md` and [the changes](docs/CHANGELOG.md).'
    );
    writeFixture(root, 'docs/ENGINEERING.md', '### D1 — Parse\n');
    writeFixture(root, 'docs/CHANGELOG.md', '- You must not read this.\n');

    // Act
    const found = readRules(root);

    // Assert
    expect(found.files).toEqual(['AGENTS.md', 'docs/ENGINEERING.md']);
    expect(found.unread).toEqual([]);
  });

  it('are none in a project without one, which says what was looked for', () => {
    // Arrange
    writeFixture(root, 'README.md', 'You must not take this for a rule.');

    // Act
    const found = readRules(root);

    // Assert
    expect(found.files).toEqual([]);
    expect(found.lookedFor).toEqual([
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      '.github/copilot-instructions.md',
      'CONTRIBUTING.md',
    ]);
  });

  it('that cannot be read are named with the reason, and the others are still read', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', '- You must ask first.\n');
    fs.mkdirSync(path.join(root, 'CLAUDE.md'));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.rules).toHaveLength(1);
    expect(read.unread).toHaveLength(1);
    expect(read.unread[0]?.file).toBe('CLAUDE.md');
    expect(read.unread[0]?.problem).toMatch(/not a file/);
  });

  it('larger than 512 KB are named as not read', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', 'a'.repeat(512 * 1024 + 1));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.unread.map(one => one.file)).toEqual(['AGENTS.md']);
    expect(read.unread[0]?.problem).toContain('512 KB');
  });

  it('outside the project are not followed', () => {
    // Arrange
    const project = path.join(root, 'project');
    writeFixture(root, 'ENGINEERING.md', '### D1 — Not ours\n');
    writeFixture(project, 'AGENTS.md', 'Read `../ENGINEERING.md`.');

    // Act
    const read = readRules(project);

    // Assert
    expect(read.files).toEqual(['AGENTS.md']);
    expect(read.rules).toEqual([]);
  });
});

describe('what enforces a rule', () => {
  it.each([
    ['**lint**; **review** for the rest', ['lint'], true],
    ['**lint**; **test** (`store.test.ts`)', ['lint'], true],
    ['**tsc**, and by a person', ['typecheck'], true],
    ['**lint**', ['lint'], false],
    ['**lint**, **tsc**', ['lint', 'typecheck'], false],
    ['**lint**, not by review', ['lint'], true],
    ['**review**, not by lint', [], false],
    ['**review**', [], false],
  ])(
    '%s: the commands are %j, and whether something else does too is %s',
    (enforcers, commands, partly) => {
      // Arrange
      const text = `### D1 — Parse\n\nEnforced by: ${enforcers}.\n`;

      // Act
      const rules = parseRules('docs/STANDARDS.md', text);

      // Assert
      expect(rules).toMatchObject([{id: 'D1', enforcedBy: commands, partly}]);
    }
  );

  it.each([
    'This is not enforced by lint.',
    'Enforced by review, not by lint.',
  ])('is no command where the text says that lint does not: %s', said => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([{id: 'D1', enforcedBy: []}]);
  });
});

describe('a heading that begins with an id', () => {
  it.each([
    '### D1 — Parse',
    '### D1 – Parse',
    '### [D1] Parse',
    '### **D1** Parse',
    '## D1: Parse',
    '## D1. Parse',
    '## D1 - Parse',
  ])(
    'is a rule where brackets, bold or a separator set the id apart: %s',
    text => {
      // Arrange
      const file = 'docs/STANDARDS.md';

      // Act
      const rules = parseRules(file, text);

      // Assert
      expect(rules).toMatchObject([{id: 'D1', title: 'Parse', line: 1}]);
    }
  );

  it.each([
    '## UTF-8 files',
    '## ES2022 modules',
    '### S3 storage',
    '## HTTP2',
  ])('is no rule where nothing sets it apart: %s', text => {
    // Arrange
    const file = 'CONTRIBUTING.md';

    // Act
    const rules = parseRules(file, text);

    // Assert
    expect(rules).toEqual([]);
  });
});

describe('the list items under a heading that names rules', () => {
  it('are rules under a deeper heading too', () => {
    // Arrange
    const text = [
      '# Agents',
      '',
      '## Rules',
      '',
      '### TypeScript',
      '',
      '- Use named exports.',
    ].join('\n');

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules.map(rule => [rule.id, rule.line])).toEqual([
      ['AGENTS.md#use-named-exports', 7],
    ]);
  });

  it.each(['## Layout', '# Layout'])(
    'end at a heading of the same or a higher level: %s',
    heading => {
      // Arrange
      const text = `## Rules\n\n### Code\n\n- Use tabs.\n\n${heading}\n\n- The source is in one folder.\n`;

      // Act
      const rules = parseRules('AGENTS.md', text);

      // Assert
      expect(rules.map(rule => rule.id)).toEqual(['AGENTS.md#use-tabs']);
    }
  );

  it('with the same words get an id each', () => {
    // Arrange
    const text = '## Rules\n\n- Use tabs.\n- Use tabs.\n';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules.map(rule => rule.id)).toEqual([
      'AGENTS.md#use-tabs',
      'AGENTS.md#use-tabs-2',
    ]);
  });
});

describe('an id that is written twice', () => {
  it('is listed at both places', () => {
    // Arrange
    const text = '### D1 — Parse\n\n## Summary\n\n- **D1** Parse again.\n';

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules.map(rule => [rule.id, rule.line])).toEqual([
      ['D1', 1],
      ['D1', 5],
    ]);
  });
});

describe('the rules files that are read', () => {
  it('are not those a link leads to outside the project, which are named with the reason', () => {
    // Arrange
    const project = path.join(root, 'project');
    const outside = path.join(root, 'outside');
    fs.mkdirSync(project);
    writeFixture(
      outside,
      'copilot-instructions.md',
      '- You must not see this.\n'
    );
    fs.symlinkSync(outside, path.join(project, '.github'), 'junction');

    // Act
    const read = readRules(project);

    // Assert
    expect(read.rules).toEqual([]);
    expect(read.files).toEqual([]);
    expect(read.unread).toEqual([
      {
        file: '.github/copilot-instructions.md',
        problem: 'it leads outside the project',
      },
    ]);
  });

  it('are read once where a link gives one a second path', () => {
    // Arrange
    writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');
    fs.symlinkSync(
      path.join(root, 'docs'),
      path.join(root, 'guide'),
      'junction'
    );
    writeFixture(
      root,
      'AGENTS.md',
      'Read `docs/STANDARDS.md` and `guide/STANDARDS.md`.\n'
    );

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md', 'docs/STANDARDS.md']);
    expect(read.rules.map(rule => rule.id)).toEqual(['D1']);
  });

  it('are 20 at most, and one past them is named as not read', () => {
    // Arrange
    const documents = Array.from(
      {length: 20},
      (_, index) => `docs/rules-${String(index + 1).padStart(2, '0')}.md`
    );
    for (const file of documents) writeFixture(root, file, 'Nothing.\n');
    writeFixture(root, 'AGENTS.md', documents.join('\n'));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toHaveLength(20);
    expect(read.unread).toEqual([
      {
        file: 'docs/rules-20.md',
        problem: 'only the first 20 rules files are read',
      },
    ]);
  });
});

describe('the rule packs of a project', () => {
  const FILE = '.lilcaddie/standards/packs/orders.json';
  const BODY = `{
  "id": "orders",
  "title": "Order rules",
  "controls": [
    {
      "id": "orders.total-not-negative",
      "title": "An order total is never negative",
      "domain": "business",
      "checks": [
        {"type": "grep", "paths": ["src/**/*.ts"], "pattern": "assertTotal"}
      ]
    }
  ]
}
`;

  it('give each control as a rule, with the file and the line where it is written', () => {
    // Arrange
    writeFixture(root, FILE, BODY);
    const signoff = {
      id: 's1',
      kind: 'approve',
      subject: FILE,
      hash: sha256(BODY),
      runId: null,
      reason: 'Agreed.',
      by: 'ada',
      createdAt: '2026-12-22T10:00:00.000Z',
    } as const;

    // Act
    const {rules} = readPackRules(root, [signoff]);

    // Assert
    expect(rules).toMatchObject([
      {
        id: 'orders.total-not-negative',
        title: 'An order total is never negative',
        file: FILE,
        line: 6,
      },
    ]);
  });

  it('that cannot be read are named with the reason', () => {
    // Arrange
    writeFixture(root, FILE, '{ broken');

    // Act
    const {rules, unread} = readPackRules(root, []);

    // Assert
    expect(rules).toEqual([]);
    expect(unread.map(one => one.file)).toEqual([FILE]);
    expect(unread[0]?.problem).toContain('is not JSON');
  });
});

describe('what enforces a rule besides a command', () => {
  it.each([
    '**lint**; **CI**',
    '**lint** and **CI**',
    '**lint**, **CI**',
    '**lint** or a colleague',
    '**lint** (names only; **review** for the rest)',
    '**lint** (names only)',
    '**lint** (**CI** for the rest)',
    '**lint**. **CI** runs it too',
    '**lint**. Then **review**',
    '**lint**; the release checklist',
  ])(
    'is anything its text names that is not a command, so that lint alone does not meet it: %s',
    enforcers => {
      // Arrange
      const text = `### D1 — Parse\n\nEnforced by: ${enforcers}.\n`;

      // Act
      const rules = parseRules('docs/STANDARDS.md', text);

      // Assert
      expect(rules).toMatchObject([
        {id: 'D1', enforcedBy: ['lint'], partly: true},
      ]);
    }
  );

  it.each([
    ['**lint** (`[G1]`)', ['lint']],
    ['**lint** (`[G6]`, `eqeqeq`, `no-var`, `prefer-const`)', ['lint']],
    [
      '**lint** (`only-throw-error`); **tsc** (`useUnknownInCatchVariables`)',
      ['lint', 'typecheck'],
    ],
    ['`lint` and `typecheck`', ['lint', 'typecheck']],
    ['the linter', ['lint']],
    ['ESLint', ['lint']],
    ['the compiler', ['typecheck']],
  ])(
    'is nothing where its text names only commands: %s',
    (enforcers, named) => {
      // Arrange
      const text = `### D1 — Parse\n\n_Enforced by: ${enforcers}._\n`;

      // Act
      const rules = parseRules('docs/STANDARDS.md', text);

      // Assert
      expect(rules).toMatchObject([
        {id: 'D1', enforcedBy: named, partly: false},
      ]);
    }
  );

  it('is nothing for each rule of this repository that lint or the compiler enforces alone', () => {
    // Arrange
    const file = 'docs/ENGINEERING.md';
    const text = fs.readFileSync(
      path.join(import.meta.dirname, '../../../..', file),
      'utf8'
    );

    // Act
    const rules = parseRules(file, text);

    // Assert
    expect(
      rules
        .filter(rule => rule.enforcedBy.length > 0 && !rule.partly)
        .map(rule => [rule.id, rule.enforcedBy])
    ).toEqual([
      ['G1', ['lint']],
      ['G5', ['lint']],
      ['G6', ['lint']],
      ['G8', ['lint', 'typecheck']],
      ['D4', ['lint', 'typecheck']],
      ['D5', ['lint']],
      ['D7', ['lint', 'typecheck']],
    ]);
  });
});

describe('a comment in a file of rules', () => {
  it.each([
    [
      'the text after it on its line',
      '<!-- a note --> - You must ask first.',
      [['You must ask first.', 1]],
    ],
    [
      'the text around it',
      '- You must <!-- a note -->ask first.',
      [['You must ask first.', 1]],
    ],
    [
      'the text after the line where it ends',
      '<!-- a note\n- You must not see this.\n--> - You must ask first.',
      [['You must ask first.', 3]],
    ],
    [
      'the text before it where it opens in the middle of a line',
      '- You must ask first. <!-- a note\n- You must not see this.\n-->\n- You must say so.',
      [
        ['You must ask first.', 1],
        ['You must say so.', 4],
      ],
    ],
    [
      'the text between two of them',
      '<!-- a --> - You must ask first. <!-- b -->\n- You must say so.',
      [
        ['You must ask first.', 1],
        ['You must say so.', 2],
      ],
    ],
    [
      'only the text before it where it is never closed',
      '- You must ask first. <!-- a note\n- You must not see this.',
      [['You must ask first.', 1]],
    ],
  ])('hides itself alone, leaving %s', (_, text, expected) => {
    // Arrange
    const file = 'AGENTS.md';

    // Act
    const rules = parseRules(file, text);

    // Assert
    expect(rules.map(rule => [rule.title, rule.line])).toEqual(expected);
  });

  it('hides the lines it covers', () => {
    // Arrange
    const text = '<!--\n- You must not see this.\n-->\n- You must ask first.\n';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules.map(rule => [rule.id, rule.line])).toEqual([
      ['AGENTS.md#you-must-ask-first', 4],
    ]);
  });

  it.each([
    [
      'inline code',
      '- You must close each `<!--` you open.\n- You must say so.',
      [
        ['You must close each `<!--` you open.', 1],
        ['You must say so.', 2],
      ],
    ],
    [
      'a code block',
      '```html\n<!--\n```\n\n- You must say so.',
      [['You must say so.', 5]],
    ],
  ])('is not opened by its first characters in %s', (_, text, expected) => {
    // Arrange
    const file = 'AGENTS.md';

    // Act
    const rules = parseRules(file, text);

    // Assert
    expect(rules.map(rule => [rule.title, rule.line])).toEqual(expected);
  });
});

describe('a list item without an id', () => {
  it('is a rule where it repeats one of another file, though it requires nothing in words', () => {
    // Arrange
    const text = '- Parse outside data. (D1)\n';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules).toMatchObject([
      {id: 'AGENTS.md#parse-outside-data', restates: ['D1']},
    ]);
  });

  it('is none where it only points to a rule of the same file', () => {
    // Arrange
    const text =
      '### D1 — Parse outside data\n\n## Summary\n\n- Parsing. (D1)\n';

    // Act
    const rules = parseRules('docs/GUIDE.md', text);

    // Assert
    expect(rules.map(rule => rule.id)).toEqual(['D1']);
  });

  it('is none in the introduction of a document that numbers its rules, whatever its title names', () => {
    // Arrange
    const text =
      '# Rules for agents\n\n- The source is in one folder.\n\n## Data\n\n### D1 — Parse outside data\n';

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules.map(rule => rule.id)).toEqual(['D1']);
  });

  it('is none where it holds no letter', () => {
    // Arrange
    const text = '## Rules\n\n- 2026\n- Use tabs.\n';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules.map(rule => rule.id)).toEqual(['AGENTS.md#use-tabs']);
  });

  it('gets an id of whole words, 80 characters of them at most', () => {
    // Arrange
    const word = 'abcdefghi';
    const text = `## Rules\n\n- ${Array.from({length: 7}, () => word).join(' ')} abcdefghij more\n- ${Array.from({length: 7}, () => word).join(' ')} abcdefghijk more\n`;

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    const seven =
      'abcdefghi-abcdefghi-abcdefghi-abcdefghi-abcdefghi-abcdefghi-abcdefghi';
    expect(rules.map(rule => rule.id)).toEqual([
      `AGENTS.md#${seven}-abcdefghij`,
      `AGENTS.md#${seven}`,
    ]);
  });
});

describe('the rules a rule repeats', () => {
  it('are those named before it is explained', () => {
    // Arrange
    const text = '- **R-1** Do it. (N1) **Why:** it broke once. (N2)\n';

    // Act
    const rules = parseRules('conventions.md', text);

    // Assert
    expect(rules).toMatchObject([{id: 'R-1', restates: ['N1']}]);
  });
});

describe('a standards document outside the project', () => {
  it('is not named at all, though a file of the project points to it', () => {
    // Arrange
    const project = path.join(root, 'project');
    writeFixture(root, 'ENGINEERING.md', '### D1 — Not ours\n');
    writeFixture(project, 'AGENTS.md', 'Read `../ENGINEERING.md`.');

    // Act
    const found = readRules(project);

    // Assert
    expect(found.files).toEqual(['AGENTS.md']);
    expect(found.unread).toEqual([]);
  });
});

describe('the rules of the bundled library', () => {
  const PROFILE = '.lilcaddie/standards/profile.json';

  it('are given under the standards profile of a project that has one, without a line', () => {
    // Arrange
    writeFixture(root, PROFILE, '{"profile": "public"}\n');

    // Act
    const {rules, unread} = readPackRules(root, []);

    // Assert
    expect(unread).toEqual([]);
    expect(rules.length).toBeGreaterThan(0);
    expect([...new Set(rules.map(rule => rule.file))]).toEqual([PROFILE]);
    expect([...new Set(rules.map(rule => rule.line))]).toEqual([null]);
  });

  it('are none in a project without a standards profile', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', '- You must ask first.\n');

    // Act
    const {rules, unread} = readPackRules(root, []);

    // Assert
    expect(rules).toEqual([]);
    expect(unread).toEqual([]);
  });
});

describe('a sentence that says a command enforces a rule', () => {
  it.each([
    ['Enforced by lint.', ['lint']],
    ['This is enforced by lint.', ['lint']],
    ['It is enforced by the compiler.', ['typecheck']],
    ['These are enforced by lint.', ['lint']],
    ['Lint enforces this.', ['lint']],
    ['The compiler reads every cast. Enforced by lint.', ['lint']],
    [
      'Enforced by lint. It is enforced by the compiler.',
      ['lint', 'typecheck'],
    ],
  ])('is met by the command alone where it says no more: %s', (said, named) => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([{id: 'D1', enforcedBy: named, partly: false}]);
  });

  it.each([
    'Partly enforced by lint.',
    'Mostly enforced by lint.',
    'This is partly enforced by lint.',
    'This cannot be fully enforced by lint.',
    'This is not fully enforced by lint.',
    'This used to be enforced by lint.',
    'This will be enforced by lint.',
    'Half of it is enforced by lint.',
    'It is hardly ever enforced by lint.',
    'Enforced by lint, but not in tests.',
    'Enforced by lint. Partly enforced by lint.',
    'Lint cannot fully enforce this.',
  ])('is not met by the command alone where it says less: %s', said => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([
      {id: 'D1', enforcedBy: ['lint'], partly: true},
    ]);
  });
});

describe('the name of a lint rule', () => {
  it.each([
    'Enforced by the `no-any` lint rule.',
    'Enforced by lint `no-any`.',
    'Enforced by lint: no-any.',
    'Enforced by the no-any lint rule.',
    'Enforced by lint `never-cast`.',
  ])('is not read as saying that lint does not enforce it: %s', said => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([{id: 'D1', enforcedBy: ['lint']}]);
  });
});

describe('a word in inline code that could be the name of a check', () => {
  it.each([
    ['a name that stands alone', 'Enforced by lint. `eqeqeq`.', ['eqeqeq']],
    [
      'a name in a sentence on something else',
      'Lint enforces this. See `eqeqeq`.',
      undefined,
    ],
    [
      'the id of a rule that stands alone',
      'Enforced by lint. `[R-12]`.',
      ['[R-12]'],
    ],
    [
      'the id of a rule that is only pointed to',
      'Lint enforces this. See `[R-12]`.',
      undefined,
    ],
    [
      'a name with a hyphen, wherever it stands',
      'Lint enforces this. See `no-any`.',
      ['no-any'],
    ],
  ])('is one only where it is meant as one: %s', (_, said, checks) => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const [rule] = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rule?.id).toBe('D1');
    expect(rule?.checks).toEqual(checks);
  });
});

describe('the whole text of a rule that lint enforces', () => {
  const LINT = 'Enforced by: **lint**.';

  it.each([
    `A person must check the names. ${LINT}`,
    `Lint covers half of this. ${LINT}`,
    `${LINT}\n\nThe names are left to a reviewer.`,
    `${LINT}\n\nThe names are read by hand.`,
    `${LINT}\n\nA test covers the names.`,
    `${LINT}\n\nIt reads only the names.`,
    `${LINT}\n\nIt reads half of them.`,
    `${LINT}\n\nIt reads a part of them.`,
    `${LINT}\n\nIt is partly in place.`,
    `${LINT}\n\nIt reads some of them.`,
    `${LINT}\n\nIt reads most of them.`,
    `${LINT}\n\nThe rest waits.`,
    `${LINT}\n\nIt reads all files except scripts.`,
    `${LINT}\n\nIt reads all files unless they are scripts.`,
    `${LINT}\n\n- It reads only the names.`,
    `${LINT}\n\nIt reads each cast.\n\n- A person reads the names.`,
    'Enforced by: **lint** (`packages/core`).',
    'Enforced by: **lint** (`src/`).',
  ])('keeps it from being met by lint alone where it says so: %j', said => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([
      {id: 'D1', enforcedBy: ['lint'], partly: true},
    ]);
  });

  it.each([
    `It reads each cast. ${LINT}`,
    `${LINT}\n\nIt reads each cast.`,
    `${LINT}\n\n- It handles something awesome.`,
    `${LINT}\n\n**Why:** a reviewer once missed most of them.`,
    'Enforced by: **lint** (`no-explicit-any`).',
    'Enforced by: **lint** (`typescript/no-any`).',
    'Enforced by: **lint** (`@scope/x`).',
  ])('leaves it to lint alone where it names no limit: %j', said => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([
      {id: 'D1', enforcedBy: ['lint'], partly: false},
    ]);
  });
});

describe('text that is struck out', () => {
  it.each([
    ['~~Enforced by lint.~~', []],
    ['~~_Enforced by: **lint**._~~', []],
    ['~~Enforced by lint.~~ Enforced by the compiler.', ['typecheck']],
    ['Enforced by lint. ~~Enforced by the compiler.~~', ['lint']],
  ])('enforces nothing: %s, %j', (said, enforcedBy) => {
    // Arrange
    const text = `### D1 — Parse\n\n${said}\n`;

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([{id: 'D1', enforcedBy, partly: false}]);
  });
});

describe('the reason for a rule', () => {
  it('ends where a sentence says what enforces the rule, so that a limit after that counts', () => {
    // Arrange
    const text =
      '### D1 — Parse\n\n**Why:** casts lie. Enforced by lint. It reads only the names.\n';

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toMatchObject([
      {id: 'D1', enforcedBy: ['lint'], partly: true},
    ]);
  });
});

describe('a line made to be slow to read', () => {
  it.each([
    [
      'marks before what enforces',
      `- Never ${'-'.repeat(128_000)}x enforced by lint`,
    ],
    ['a fence with a break of another kind', `${'`'.repeat(200_000)}\u2028x`],
    ['a fence of tildes with such a break', `${'~'.repeat(200_000)}\u2028x`],
  ])('takes no longer than any other: %s', (_, line) => {
    // Arrange
    const text = `- **R-1** Never log a secret.\n\n${line}\n`;
    const began = performance.now();

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(performance.now() - began).toBeLessThan(3_000);
    expect(rules[0]).toMatchObject({
      id: 'R-1',
      title: 'Never log a secret.',
    });
  });
});

describe('a word that stands before what enforces a rule', () => {
  it.each([
    ['x', true],
    ['\u{1D431}', true],
    ['—', false],
  ])(
    'limits what is enforced where it is a word, of any alphabet: %s, %s',
    (word, partly) => {
      // Arrange
      const text = `- **R-1** Never log a secret. ${word} enforced by lint.\n`;

      // Act
      const rules = parseRules('AGENTS.md', text);

      // Assert
      expect(rules).toMatchObject([{id: 'R-1', enforcedBy: ['lint'], partly}]);
    }
  );
});

/** Every way a file can be asked about, but for `realpathSync.native`, which is a property of one of them. */
const QUESTIONS = [
  'accessSync',
  'existsSync',
  'lstatSync',
  'openSync',
  'opendirSync',
  'readFileSync',
  'readdirSync',
  'readlinkSync',
  'realpathSync',
  'statSync',
] as const;

/** The questions to the disk from now on about a path that `isMeant` picks. Those that `isRefused` never reach it. */
function questionsAbout(
  isMeant: (file: string) => boolean,
  isRefused: boolean
): string[] {
  const asked: string[] = [];
  const watched =
    (name: string, real: unknown) =>
    (where: unknown, ...rest: readonly unknown[]): boolean => {
      if (isMeant(String(where))) {
        asked.push(`${name} ${String(where)}`);
        if (isRefused) {
          if (name === 'existsSync') return false;
          throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'});
        }
      }
      return (real as (...args: readonly unknown[]) => boolean)(where, ...rest);
    };
  const {native} = nodeFs.realpathSync;
  for (const name of QUESTIONS) {
    const real: unknown = nodeFs[name];
    vi.spyOn(nodeFs, name as 'existsSync').mockImplementation(
      watched(name, real)
    );
  }
  Object.assign(nodeFs.realpathSync, {
    native: watched('realpathSync.native', native),
  });
  syncBuiltinESMExports();
  return asked;
}

describe('a document that an instruction file names', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    syncBuiltinESMExports();
  });

  it.each([
    '//share.invalid/x/STANDARDS.md',
    '\\\\share.invalid\\x\\STANDARDS.md',
    '@//share.invalid/x/STANDARDS.md',
    '/share.invalid/STANDARDS.md',
    '\\share.invalid\\STANDARDS.md',
    '../share.invalid/STANDARDS.md',
    '..\\share.invalid\\STANDARDS.md',
    'docs/../../share.invalid/STANDARDS.md',
  ])(
    'is dropped before the disk is asked about it where its path is absolute or leaves the project: %s',
    named => {
      // Arrange
      writeFixture(
        root,
        'AGENTS.md',
        `- You must ask first.\n\nRead \`${named}\`.\n`
      );
      const asked = questionsAbout(
        file => file.includes('share.invalid'),
        true
      );

      // Act
      const read = readRules(root);

      // Assert
      expect(asked).toEqual([]);
      expect(read.files).toEqual(['AGENTS.md']);
      expect(read.unread).toEqual([]);
      expect(read.rules.map(rule => rule.id)).toEqual([
        'AGENTS.md#you-must-ask-first',
      ]);
    }
  );

  it('is read where its path goes up from the folder of that file and stays in the project', () => {
    // Arrange
    writeFixture(
      root,
      '.github/copilot-instructions.md',
      'Read `../docs/STANDARDS.md`.\n'
    );
    writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual([
      '.github/copilot-instructions.md',
      'docs/STANDARDS.md',
    ]);
    expect(read.unread).toEqual([]);
  });

  it('is not followed to its real path where it is not there', () => {
    // Arrange
    const names = Array.from(
      {length: 3},
      (_, index) => `gone/rules-${index}.md`
    );
    writeFixture(root, 'AGENTS.md', `- Never cast.\n\n${names.join('\n')}\n`);
    const asked = questionsAbout(file => file.includes('gone'), false);

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md']);
    expect(asked.filter(one => one.startsWith('realpathSync'))).toEqual([]);
  });
});

describe('the documents that one instruction file names', () => {
  /** Names of documents that are not there. */
  const gone = (count: number): string =>
    Array.from({length: count}, (_, index) => `gone/rules-${index}.md`).join(
      '\n'
    );

  it('are looked for up to the 200th, though the others are not there', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', `${gone(199)}\ndocs/STANDARDS.md\n`);
    writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md', 'docs/STANDARDS.md']);
    expect(read.unread).toEqual([]);
  });

  it('are not looked for past the 200th, which is said once for that file', () => {
    // Arrange
    writeFixture(
      root,
      'AGENTS.md',
      `${gone(200)}\ndocs/STANDARDS.md\ndocs/style.md\n`
    );
    writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');
    writeFixture(root, 'docs/style.md', '### D2 — Name\n');

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md']);
    expect(read.rules).toEqual([]);
    expect(read.unread).toEqual([
      {
        file: 'AGENTS.md',
        problem: 'only the first 200 documents it names are looked for',
      },
    ]);
  });

  it('count once where a name repeats', () => {
    // Arrange
    writeFixture(
      root,
      'AGENTS.md',
      `${gone(199)}\n${gone(199)}\ndocs/STANDARDS.md\n`
    );
    writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md', 'docs/STANDARDS.md']);
    expect(read.unread).toEqual([]);
  });

  it('are counted for each instruction file by itself', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', gone(201));
    writeFixture(root, 'CLAUDE.md', 'Read docs/STANDARDS.md.\n');
    writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md', 'CLAUDE.md', 'docs/STANDARDS.md']);
    expect(read.unread).toEqual([
      {
        file: 'AGENTS.md',
        problem: 'only the first 200 documents it names are looked for',
      },
    ]);
  });

  it('take no long time to look for, however many they are', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', gone(4_000));
    const began = performance.now();

    // Act
    const read = readRules(root);

    // Assert
    expect(performance.now() - began).toBeLessThan(1_500);
    expect(read.files).toEqual(['AGENTS.md']);
  });
});

describe('a file of rules that has two names', () => {
  it('is read once, under the first of them, where the second is a hard link', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', '- You must ask first.\n');
    fs.linkSync(path.join(root, 'AGENTS.md'), path.join(root, 'CLAUDE.md'));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md']);
    expect(read.rules.map(rule => rule.id)).toEqual([
      'AGENTS.md#you-must-ask-first',
    ]);
    expect(read.unread).toEqual([]);
  });

  // Elsewhere the disk may keep two files whose names differ in letter case.
  it.runIf(process.platform === 'win32')(
    'is read once, under the first of them, where they differ in letter case',
    () => {
      // Arrange
      writeFixture(root, 'docs/STANDARDS.md', '### D1 — Parse\n');
      writeFixture(
        root,
        'AGENTS.md',
        'Read docs/STANDARDS.md and DOCS/standards.md.\n'
      );

      // Act
      const read = readRules(root);

      // Assert
      expect(read.files).toEqual(['AGENTS.md', 'docs/STANDARDS.md']);
      expect(read.rules.map(rule => [rule.id, rule.file])).toEqual([
        ['D1', 'docs/STANDARDS.md'],
      ]);
    }
  );

  it('is not taken for one where a second file holds the same text', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', '- You must ask first.\n');
    writeFixture(root, 'CLAUDE.md', '- You must ask first.\n');

    // Act
    const read = readRules(root);

    // Assert
    expect(read.files).toEqual(['AGENTS.md', 'CLAUDE.md']);
  });
});

describe('the rules of all written files together', () => {
  /** A text with as many rules, each with an id of its own. */
  const rulesText = (prefix: string, count: number): string =>
    Array.from(
      {length: count},
      (_, index) => `- **${prefix}-${index + 1}** Rule.\n`
    ).join('');

  it('are all read where they are 5,000', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', rulesText('R', 4_999));
    writeFixture(root, 'CLAUDE.md', rulesText('C', 1));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.rules).toHaveLength(5_000);
    expect(read.rules.at(-1)?.id).toBe('C-1');
    expect(read.unread).toEqual([]);
  });

  it('are the first 5,000 where one file holds one more, which is named', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', rulesText('R', 5_001));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.rules).toHaveLength(5_000);
    expect(read.rules.at(-1)?.id).toBe('R-5000');
    expect(read.unread).toEqual([
      {file: 'AGENTS.md', problem: 'only the first 5000 rules are read'},
    ]);
  });

  it('are those that fit of the file that passes 5,000 and none of a file after it, both of which are named', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', rulesText('R', 4_999));
    writeFixture(root, 'CLAUDE.md', rulesText('C', 2));
    writeFixture(root, 'GEMINI.md', rulesText('G', 1));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.rules).toHaveLength(5_000);
    expect(read.rules.at(-1)?.id).toBe('C-1');
    expect(read.unread).toEqual([
      {file: 'CLAUDE.md', problem: 'only the first 5000 rules are read'},
      {file: 'GEMINI.md', problem: 'only the first 5000 rules are read'},
    ]);
  });
});

describe('marks of inline code', () => {
  const COMMENT = '<!-- a -->';

  it.each([
    [
      'closed on the same line',
      `- You must write \`${COMMENT}\` here.`,
      'You must write `<!-- a -->` here.',
    ],
    [
      'closed two lines below',
      `- You must write \`${COMMENT}\nb\nc\` here.`,
      'You must write `<!-- a --> b c` here.',
    ],
    [
      'closed after a run of another length',
      `- You must write \`\`${COMMENT} \` b\`\` here.`,
      'You must write ``<!-- a --> ` b`` here.',
    ],
    [
      'closed only by marks inside what would be a comment',
      '- You must write `b <!-- a ` --> here.',
      'You must write `b <!-- a ` --> here.',
    ],
  ])(
    'open code, in which a comment is text, where they are %s',
    (_, text, title) => {
      // Arrange
      const file = 'AGENTS.md';

      // Act
      const rules = parseRules(file, text);

      // Assert
      expect(rules.map(rule => rule.title)).toEqual([title]);
    }
  );

  it.each([
    [
      'not closed',
      `- You must write \`${COMMENT} here.`,
      'You must write ` here.',
    ],
    [
      'closed by a run of another length',
      `- You must write \`${COMMENT} b\`\` here.`,
      'You must write ` b`` here.',
    ],
    [
      'closed by a run of another length on the next line',
      `- You must write \`${COMMENT} b\nc\`\` here.`,
      'You must write ` b c`` here.',
    ],
    [
      'the last of their length, though a pair stands before them',
      `- You must write \`b\` and \`${COMMENT} c here.`,
      'You must write `b` and ` c here.',
    ],
    [
      'ended by a blank line',
      `- You must write \`${COMMENT} b\n\nc\` here.`,
      'You must write ` b',
    ],
    [
      'ended by a heading',
      `- You must write \`${COMMENT} b\n# c\` here.`,
      'You must write ` b',
    ],
    [
      'ended by a list item',
      `- You must write \`${COMMENT} b\n- c\` here.`,
      'You must write ` b',
    ],
    [
      'ended by a code block',
      `- You must write \`${COMMENT} b\n~~~\nc\` here.\n~~~`,
      'You must write ` b',
    ],
  ])(
    'are text, beside which a comment is hidden, where they are %s',
    (_, text, title) => {
      // Arrange
      const file = 'AGENTS.md';

      // Act
      const rules = parseRules(file, text);

      // Assert
      expect(rules.map(rule => rule.title)).toEqual([title]);
    }
  );

  it('are found in no long time where a paragraph holds runs of every length and none is closed', () => {
    // Arrange
    const runs = Array.from({length: 300}, (_, index) =>
      '`'.repeat(index + 1)
    ).join(' ');
    const text = `- **R-1** Never cast. ${runs}\n${'a\n'.repeat(60_000)}`;
    const began = performance.now();

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(performance.now() - began).toBeLessThan(1_000);
    expect(rules.map(rule => [rule.id, rule.title, rule.line])).toEqual([
      ['R-1', 'Never cast.', 1],
    ]);
  });
});

describe('the rules of packs that were read before', () => {
  it('are given without reading them from the project again', () => {
    // Arrange
    const file = '.lilcaddie/standards/packs/orders.json';
    writeFixture(root, file, {
      id: 'orders',
      title: 'Order rules',
      controls: [
        {
          id: 'orders.total-not-negative',
          title: 'An order total is never negative',
          domain: 'business',
          checks: [
            {type: 'grep', paths: ['src/**/*.ts'], pattern: 'assertTotal'},
          ],
        },
      ],
    });
    const hash = sha256(fs.readFileSync(path.join(root, file), 'utf8'));
    const signoff = {
      id: 's1',
      kind: 'approve',
      subject: file,
      hash,
      runId: null,
      reason: 'Agreed.',
      by: 'ada',
      createdAt: '2026-12-22T10:00:00.000Z',
    } as const;
    const packs = readProjectPacks(root);
    fs.rmSync(path.join(root, file));

    // Act
    const found = readPackRules(root, [signoff], packs);

    // Assert
    expect(found.rules.map(rule => [rule.id, rule.file])).toEqual([
      ['orders.total-not-negative', file],
    ]);
    expect(found.unread).toEqual([]);
  });
});
