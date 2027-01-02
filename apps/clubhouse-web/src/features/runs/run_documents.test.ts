import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done, openPage, type OpenPage} from '../../testing/page.js';
import {buttonSaying, textOf, textsOf} from '../../testing/page_parts.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const RUN = '/api/checkouts/c1/runs/r_1';

const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

const run = {
  id: 'r_1',
  loop: 'ship',
  level: 'results',
  goal: null,
  state: 'escalated',
  mark: 'verified',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
  phases: [],
  tickets: [],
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

/** Opens the page of the run r_1, of whose documents the server says `documents`. */
async function visitGiven(documents: object | null): Promise<void> {
  open = await openPage('/checkouts/c1/runs/r_1', {
    session: READER,
    documents,
  });
  await open.answer(RUN, run);
}

function section(): HTMLElement {
  const found = [...open.root.querySelectorAll('h2')]
    .find(heading => textOf(heading) === 'Documents')
    ?.closest('section');
  if (!found) throw new Error('No section is headed "Documents".');
  return found;
}

describe('the documents on the page of a run', () => {
  it('are listed by file with their size, each leading to its own page, with when they were received', async () => {
    // Arrange
    const documents = [
      {file: 'docs/features/csv export/spec & plan.md', bytes: 16_384},
      {file: 'docs/features/csv export/idea.md', bytes: 1},
    ];

    // Act
    await visitGiven({receivedAt: RECEIVED, documents, leftOut: []});

    // Assert
    expect(
      [...section().querySelectorAll('li')].map(entry => [
        textOf(entry),
        entry.querySelector('a')?.getAttribute('href'),
      ])
    ).toEqual([
      [
        'docs/features/csv export/spec & plan.md 16.4 kB',
        '/checkouts/c1/runs/r_1/documents?file=docs%2Ffeatures%2Fcsv+export%2Fspec+%26+plan.md',
      ],
      [
        'docs/features/csv export/idea.md 1 byte',
        '/checkouts/c1/runs/r_1/documents?file=docs%2Ffeatures%2Fcsv+export%2Fidea.md',
      ],
    ]);
    expect(section().querySelector('time')?.getAttribute('datetime')).toBe(
      RECEIVED
    );
    expect(textOf(section())).not.toContain('Left out');
  });

  it('are said not to have been received, where the server holds none', async () => {
    // Arrange
    const none = {receivedAt: null, documents: [], leftOut: []};

    // Act
    await visitGiven(none);

    // Assert
    expect(textsOf(section(), 'p')).toEqual([
      'No documents were received for this run.',
    ]);
    expect(textsOf(section(), 'li')).toEqual([]);
  });

  it('are followed by those left out, each with why in words', async () => {
    // Arrange
    const documents = [{file: 'docs/spec.md', bytes: 700}];
    const leftOut = [
      {file: 'docs/big.md', why: 'size'},
      {file: 'docs/odd.md', why: 'not-text'},
      {file: 'docs/last.md', why: 'number'},
      {file: 'docs/gone.md', why: 'gone'},
      {file: 'docs/hidden.md', why: 'name'},
      {file: 'docs/heavy.md', why: 'set-size'},
    ];

    // Act
    await visitGiven({receivedAt: RECEIVED, documents, leftOut});

    // Assert
    expect(textsOf(section(), 'h3')).toEqual(['Left out']);
    expect(textsOf(section(), 'li')).toEqual([
      'docs/spec.md 700 bytes',
      'docs/big.md larger than 512 KiB',
      'docs/odd.md not text',
      'docs/last.md after the first 80 documents',
      'docs/gone.md no longer there when the documents were sent',
      'docs/hidden.md its name is too long, or holds what cannot be shown',
      'docs/heavy.md past the 16 MiB a run’s documents may take together',
    ]);
    expect(section().querySelectorAll('a')).toHaveLength(1);
  });

  it('are said to have all been left out, where the set held none', async () => {
    // Arrange
    const leftOut = [{file: 'docs/big.md', why: 'size'}];

    // Act
    await visitGiven({receivedAt: RECEIVED, documents: [], leftOut});

    // Assert
    expect(textOf(section())).toContain(
      'Every document of this run was left out.'
    );
    expect(textsOf(section(), 'li')).toEqual([
      'docs/big.md larger than 512 KiB',
    ]);
  });

  it('leave the rest of the page as it is where they cannot be given, and are asked for again on "Try again"', async () => {
    // Arrange
    await visitGiven(null);
    await open.answer(`${RUN}/documents`, null, SERVER_FAILED);
    const before = {
      alerts: textsOf(section(), '[role=alert]').length,
      headings: textsOf(open.root, 'main h2').length,
    };
    const again = buttonSaying(section(), 'Try again');

    // Act
    await done(() => {
      again.click();
    });

    // Assert
    await open.answer(`${RUN}/documents`, {
      receivedAt: RECEIVED,
      documents: [{file: 'docs/spec.md', bytes: 7}],
      leftOut: [],
    });
    expect(before).toEqual({alerts: 1, headings: 5});
    expect(textsOf(section(), 'li')).toEqual(['docs/spec.md 7 bytes']);
  });

  it('break no rule of accessibility', async () => {
    // Arrange
    await visitGiven({
      receivedAt: RECEIVED,
      documents: [{file: 'docs/spec.md', bytes: 700}],
      leftOut: [{file: 'docs/big.md', why: 'size'}],
    });

    // Act
    const report = await axe.run(section(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
  });
});
