import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openPage, type OpenPage} from '../../testing/page.js';
import {textOf, textsOf} from '../../testing/page_parts.js';

const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

const AT_NINE = '2026-03-01T09:00:00.000Z';
const AT_TEN = '2026-03-01T10:00:00.000Z';
const AT_ELEVEN = '2026-03-01T11:00:00.000Z';

const NOT_IN_A_RECORD =
  'Waivers a person recorded for every run are not part of a run’s record, so this page cannot show them.';
const WORDS_NOT_SENT =
  'Notes, reasons and the files they are about are not shown, because this record was sent without them.';
const NOT_KNOWN =
  'What people approved or let through in this run is not known: the server gave no answer about it.';

const run = {
  id: 'r_1',
  loop: 'ship',
  level: 'full',
  goal: null,
  state: 'completed',
  mark: 'verified',
  receivedAt: AT_ELEVEN,
  checkedAt: AT_ELEVEN,
  phases: [],
  tickets: [],
};

/** An act of which the record tells nothing but its kind. */
const bare = {
  at: null,
  by: null,
  phase: null,
  check: null,
  standing: null,
  settled: [],
  until: null,
  texts: [],
  paths: null,
};

const approval = {
  ...bare,
  kind: 'approval',
  at: AT_TEN,
  by: 'Dana',
  phase: 'ship',
};
const waiver = {
  ...bare,
  kind: 'waiver',
  at: AT_NINE,
  by: 'mcp:claude',
  phase: 'check',
  check: 'grep:todo',
  standing: 'waiting',
};
const breakGlass = {
  ...bare,
  kind: 'break-glass',
  at: AT_TEN,
  by: 'Dana',
  phase: 'build',
  until: AT_ELEVEN,
};
const letThrough = {
  ...bare,
  kind: 'change-let-through',
  at: AT_TEN,
  by: 'cli:dana',
  phase: 'build',
};

let open: OpenPage;

beforeEach(() => {
  // A time reads the same on every machine.
  vi.stubEnv('TZ', 'UTC');
});

afterEach(() => {
  open.server.verify();
  vi.unstubAllEnvs();
});

/** Opens the page of a run whose answer is `answer`. */
async function visitGiven(answer: object): Promise<void> {
  open = await openPage('/checkouts/c1/runs/r_1', {session: READER});
  await open.answer('/api/checkouts/c1/runs/r_1', answer);
}

/** Opens the page of a run in which these acts happened. */
const visitWith = async (...latest: readonly object[]): Promise<void> =>
  visitGiven({...run, acts: {total: latest.length, latest}});

/** The part of the page that shows what people let through. */
function part(): HTMLElement {
  const found = [...open.root.querySelectorAll('h2')]
    .find(heading => textOf(heading) === 'Approvals and exceptions')
    ?.closest('section');
  if (found === null || found === undefined) {
    throw new Error('The page has no part "Approvals and exceptions".');
  }
  return found;
}

const headings = (): string[] => textsOf(part(), 'ol > li h3');
const facts = (): string[] => textsOf(part(), 'ol > li h3 + p');
const badges = (): string[] => textsOf(part(), 'ol > li [data-slot=badge]');
const quoted = (): Array<string | null> =>
  [...part().querySelectorAll('blockquote')].map(found => found.textContent);

describe('what people approved and let through, on the page of a run', () => {
  it('shows an approval with its phase, when it was given and by whom', async () => {
    // Arrange
    const acts = [approval];

    // Act
    await visitWith(...acts);

    // Assert
    expect(headings()).toEqual(['Approval of the phase ship']);
    expect(facts()).toEqual(['1 Mar 2026, 10:00 GMT+0, by Dana']);
    expect(part().querySelector('time')?.getAttribute('datetime')).toBe(AT_TEN);
  });

  it.each([
    ['waiting', 'waiting for a person'],
    ['confirmed', 'confirmed'],
    ['refused', 'refused'],
    ['revoked', 'revoked'],
  ])(
    'shows a waiver with its check, its phase and how it stands: %s',
    async (standing, words) => {
      // Arrange
      const acts = [{...waiver, standing}];

      // Act
      await visitWith(...acts);

      // Assert
      expect(headings()).toEqual(['Waiver for the check grep:todo']);
      expect(badges()).toEqual([words]);
      expect(facts()).toEqual([
        '1 Mar 2026, 09:00 GMT+0, by mcp:claude, in the phase check',
      ]);
    }
  );

  it('shows who settled a waiver and when, each time', async () => {
    // Arrange
    const settled = [
      {standing: 'confirmed', at: AT_TEN, by: 'cli:dana'},
      {standing: 'revoked', at: AT_ELEVEN, by: 'cli:kim'},
    ];

    // Act
    await visitWith({...waiver, standing: 'revoked', settled});

    // Assert
    expect(textsOf(part(), 'ol > li ul[aria-label="Settled"] > li')).toEqual([
      'confirmed 1 Mar 2026, 10:00 GMT+0, by cli:dana',
      'revoked 1 Mar 2026, 11:00 GMT+0, by cli:kim',
    ]);
  });

  it('shows a break-glass with the time until which it held', async () => {
    // Arrange
    const acts = [breakGlass];

    // Act
    await visitWith(...acts);

    // Assert
    expect(headings()).toEqual([
      'Break-glass: protected files could be changed until 1 Mar 2026, 11:00 GMT+0',
    ]);
    expect(facts()).toEqual([
      '1 Mar 2026, 10:00 GMT+0, by Dana, in the phase build',
    ]);
  });

  it('shows that a change to protected files was let through, with the files', async () => {
    // Arrange
    const paths = {first: ['ci/build.yml', 'LICENSE'], total: 2};

    // Act
    await visitWith({...letThrough, paths});

    // Assert
    expect(headings()).toEqual(['A change to protected files was let through']);
    expect(textsOf(part(), 'ul[aria-label="Files"] > li')).toEqual([
      'ci/build.yml',
      'LICENSE',
    ]);
  });

  it('lists the acts in the order the server gives them, as a list with its number', async () => {
    // Arrange
    const acts = [breakGlass, letThrough, waiver, approval];

    // Act
    await visitWith(...acts);

    // Assert
    expect(headings()).toEqual([
      'Break-glass: protected files could be changed until 1 Mar 2026, 11:00 GMT+0',
      'A change to protected files was let through',
      'Waiver for the check grep:todo',
      'Approval of the phase ship',
    ]);
    expect(textOf(part().querySelector('h2 ~ *') ?? part())).toBe('4');
  });

  it('shows the note or reason as text its writer wrote, never as markup', async () => {
    // Arrange
    const texts = [
      {of: 'reason', text: '<img src=x> It is a name', cut: false},
      {of: 'file', text: 'src/a.ts', cut: false},
      {of: 'rule', text: 'no-todo', cut: false},
      {of: 'text', text: 'const todo = 1', cut: false},
    ];

    // Act
    await visitWith({...waiver, texts});

    // Assert
    expect(quoted()).toEqual(['<img src=x> It is a name']);
    expect(textsOf(part(), 'figcaption')).toEqual(['written by mcp:claude']);
    expect(part().querySelector('img')).toBeNull();
    expect(
      [...part().querySelectorAll('dt')].map(term => [
        textOf(term),
        term.nextElementSibling === null
          ? null
          : textOf(term.nextElementSibling),
      ])
    ).toEqual([
      ['File', 'src/a.ts'],
      ['Rule', 'no-todo'],
      ['Line', 'const todo = 1'],
    ]);
  });

  it('says of a text that was cut that only its beginning is shown', async () => {
    // Arrange
    const texts = [{of: 'note', text: 'n'.repeat(2_000), cut: true}];

    // Act
    await visitWith({...approval, texts});

    // Assert
    expect(quoted()).toEqual(['n'.repeat(2_000)]);
    expect(textOf(part())).toContain(
      'Only the first 2,000 characters are shown.'
    );
  });

  it('says so of a text of the finding too', async () => {
    // Arrange
    const texts = [{of: 'text', text: 'x'.repeat(1_999), cut: true}];

    // Act
    await visitWith({...waiver, texts});

    // Assert
    expect(textsOf(part(), 'dd')).toEqual([
      `${'x'.repeat(1_999)}Only the first 1,999 characters are shown.`,
    ]);
  });

  it('shows no list of files for an act that names none', async () => {
    // Arrange
    const paths = {first: [], total: 0};

    // Act
    await visitWith({...letThrough, paths});

    // Assert
    expect(headings()).toEqual(['A change to protected files was let through']);
    expect(part().querySelector('ul')).toBeNull();
  });

  it('says how many paths there are beyond those shown', async () => {
    // Arrange
    const first = Array.from({length: 20}, (_, at) => `ci/${at}`);

    // Act
    await visitWith({...breakGlass, paths: {first, total: 25}});

    // Assert
    expect(textsOf(part(), 'ul[aria-label="Files"] > li')).toEqual(first);
    expect(textOf(part())).toContain('and 5 more');
  });

  it('says how many acts the record holds where only the latest are shown', async () => {
    // Arrange
    const latest = Array.from({length: 200}, () => approval);

    // Act
    await visitGiven({...run, acts: {total: 250, latest}});

    // Assert
    expect(headings().length).toBe(200);
    expect(textOf(part())).toContain(
      'The record holds 250 of these. The latest 200 are shown.'
    );
  });

  it('shows what is left of an act of which the record tells nothing but its kind', async () => {
    // Arrange
    const kinds = ['approval', 'waiver', 'break-glass', 'change-let-through'];

    // Act
    await visitWith(...kinds.map(kind => ({...bare, kind})));

    // Assert
    expect(headings()).toEqual([
      'Approval',
      'Waiver',
      'Break-glass: protected files could be changed for a time',
      'A change to protected files was let through',
    ]);
    expect(facts()).toEqual([]);
    expect(badges()).toEqual([]);
  });
});

describe('what a record does not tell of people, on the page of a run', () => {
  it('says that the words people wrote were not sent, at the level results', async () => {
    // Arrange
    const acts = {total: 1, latest: [approval]};

    // Act
    await visitGiven({...run, level: 'results', acts});

    // Assert
    expect(textOf(part())).toContain(WORDS_NOT_SENT);
  });

  it('does not say so at the level full, nor where there is no act', async () => {
    // Arrange
    const acts = {total: 1, latest: [approval]};

    // Act
    await visitGiven({...run, acts});

    // Assert
    expect(textOf(part())).not.toContain(WORDS_NOT_SENT);
    expect(textOf(part())).toContain(NOT_IN_A_RECORD);
  });

  it('says that the record holds none, and that standing waivers are not in it', async () => {
    // Arrange
    const acts = {total: 0, latest: []};

    // Act
    await visitGiven({...run, level: 'results', acts});

    // Assert
    expect(textsOf(part(), 'p')).toEqual([
      'This record holds no approval of a phase, no waiver and no break-glass.',
      NOT_IN_A_RECORD,
    ]);
  });

  it.each([
    ['of a server that could not read the record', {...run, acts: null}],
    ['of an older server, which says nothing of it', run],
  ])(
    'says that it is not known, and not that there was nothing, in the answer %s',
    async (_kind, answer) => {
      // Arrange
      const given = answer;

      // Act
      await visitGiven(given);

      // Assert
      expect(textsOf(part(), 'p')).toEqual([NOT_KNOWN]);
      expect(part().querySelector('ol')).toBeNull();
    }
  );

  it('can be read by a screen reader: no rule of axe is broken', async () => {
    // Arrange
    const texts = [{of: 'reason', text: 'It is a name', cut: true}];
    await visitWith({...waiver, texts}, breakGlass, letThrough, approval);

    // Act
    const report = await axe.run(part(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(headings().length).toBe(4);
  });
});
