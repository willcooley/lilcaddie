import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-method-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/check.json', {
    name: 'check',
    phases: [
      {
        id: 'review',
        gates: [{type: 'evidence', kind: 'review', needsMethod: true}],
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

/** The methods of the evidence the run holds, oldest first; null where none was stated. */
function methods(): Array<string | null> {
  const session = openProject(root);
  try {
    return session.engine
      .queryLedger({kind: 'evidence.added', limit: 50})
      .events.map(event => {
        const method = event.payload['method'];
        return typeof method === 'string' ? method : null;
      });
  } finally {
    session.close();
  }
}

describe('lilcaddie evidence add --method', () => {
  it('records a review by a separate session and prints what the checks left aside', async () => {
    // Arrange
    await lilcaddie('start', 'check');

    // Act
    const result = await lilcaddie(
      'evidence',
      'add',
      'review',
      'Read the diff; approve.',
      '--method',
      'separate'
    );

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.trimEnd().split('\n')).toEqual([
      'Recorded "review" evidence #1, made by a separate session.',
      'The checks set nothing aside in this run, and no evidence recorded before this carries a caveat.',
    ]);
    expect(methods()).toEqual(['separate']);
  });

  it('records a review by the session that wrote the work, saying it carries a caveat', async () => {
    // Arrange
    await lilcaddie('start', 'check');

    // Act
    const result = await lilcaddie(
      'evidence',
      'add',
      'review',
      'Read my own diff.',
      '--method',
      'author'
    );

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')[0]).toBe(
      'Recorded "review" evidence #1, made by the session that wrote the work. It carries a caveat wherever it is shown, and a gate may refuse it.'
    );
    expect(methods()).toEqual(['author']);
  });

  it('refuses a method that is neither word, naming the two, and records nothing', async () => {
    // Arrange
    await lilcaddie('start', 'check');

    // Act
    const result = await lilcaddie(
      'evidence',
      'add',
      'review',
      'Read it.',
      '--method',
      'isolated'
    );

    // Assert
    expect(result.code).not.toBe(EXIT_OK);
    expect(result.err).toContain('separate');
    expect(result.err).toContain('author');
    expect(methods()).toEqual([]);
  });

  it('prints what it always did for a record with no method', async () => {
    // Arrange
    await lilcaddie('start', 'check');

    // Act
    const result = await lilcaddie('evidence', 'add', 'review', 'Read it.');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.trimEnd()).toBe('Recorded "review" evidence #1.');
    expect(methods()).toEqual([null]);
  });

  it('names the option in the command’s usage', async () => {
    // Arrange, Act
    const result = await lilcaddie('help', 'evidence', 'add');

    // Assert
    expect(result.out).toContain('[--method <separate|author>]');
  });

  it('prints a waiver that set a finding aside, with its gate, scope and reason', async () => {
    // Arrange: a loop whose first phase passes only because a person waived its one finding.
    writeFixture(root, '.lilcaddie/loops/built.json', {
      name: 'built',
      phases: [
        {
          id: 'build',
          gates: [
            {
              id: 'no-todo',
              type: 'grep',
              path: 'src/**',
              pattern: 'TODO',
              absent: true,
            },
          ],
        },
        {
          id: 'review',
          gates: [{type: 'evidence', kind: 'review', needsMethod: true}],
        },
      ],
    });
    writeFixture(root, 'src/a.ts', '// TODO a\n');
    await lilcaddie(
      'waive',
      'no-todo',
      '--scope',
      'everywhere',
      '--reason',
      'The marker is quoted in a test fixture.'
    );
    await lilcaddie('start', 'built');
    expect((await lilcaddie('advance')).code).toBe(EXIT_OK);

    // Act
    const result = await lilcaddie(
      'evidence',
      'add',
      'review',
      'Read the diff.',
      '--method',
      'separate'
    );

    // Assert
    const lines = result.out.trimEnd().split('\n');
    expect(result.code).toBe(EXIT_OK);
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('What the checks let through in this run (1):');
    expect(lines[2]).toMatch(
      /^- waiver \S+ on gate "no-todo" \(everywhere\): The marker is quoted in a test fixture\.$/
    );
  });
});
