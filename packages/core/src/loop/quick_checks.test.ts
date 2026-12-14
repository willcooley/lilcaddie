import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {writeFixture} from '@lilcaddie/testing';

import {parseLoop, type Gate} from './definition.js';
import {runQuickChecks} from './quick_checks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-quick-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function gatesOf(...gates: ReadonlyArray<Record<string, unknown>>): Gate[] {
  return [
    ...parseLoop({name: 'test', phases: [{id: 'work', gates}]}, 'test')
      .phases[0]!.gates,
  ];
}

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
  quick: true,
};

describe('runQuickChecks', () => {
  it('reports the check and the message it gave when a changed file breaks it', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts']);

    // Assert
    expect(report).toEqual({
      findings: [
        {
          gate: 'no-todo',
          message: 'Remove these matches of /TODO/:\nsrc/a.ts:1: // TODO later',
          files: ['src/a.ts'],
          timedOut: false,
        },
      ],
      leftOut: 0,
    });
  });

  it('reports nothing when the changed files are clean', () => {
    // Arrange
    write('src/a.ts', 'export const a = 1;\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts']);

    // Assert
    expect(report).toEqual({findings: [], leftOut: 0});
  });

  it('reads only the files it was given', () => {
    // Arrange
    write('src/a.ts', 'export const a = 1;\n');
    write('src/b.ts', '// TODO in a file nobody just changed\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts']);

    // Assert
    expect(report).toEqual({findings: [], leftOut: 0});
  });

  it('leaves out a changed file the check does not cover', () => {
    // Arrange
    write('docs/a.md', 'TODO write this\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['docs/a.md']);

    // Assert
    expect(report).toEqual({findings: [], leftOut: 0});
  });

  it('does not run a gate that is not marked as a quick check', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');
    const unmarked = {...NO_TODO, quick: undefined};

    // Act
    const report = runQuickChecks(root, gatesOf(unmarked), ['src/a.ts']);

    // Assert
    expect(report).toEqual({findings: [], leftOut: 0});
  });

  it('gives the gate’s own message where it has one', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');
    const gates = gatesOf({...NO_TODO, message: 'Finish it or file it.'});

    // Act
    const report = runQuickChecks(root, gates, ['src/a.ts']);

    // Assert
    expect(report.findings).toEqual([
      {
        gate: 'no-todo',
        message: 'Finish it or file it.',
        files: ['src/a.ts'],
        timedOut: false,
      },
    ]);
  });

  it('skips a changed file that is no longer there', () => {
    // Arrange
    write('src/a.ts', 'export const a = 1;\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), [
      'src/a.ts',
      'src/gone.ts',
    ]);

    // Assert
    expect(report).toEqual({findings: [], leftOut: 0});
  });

  it('says only that the named check did not finish when it passes its 5 seconds', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');
    write('src/b.ts', '// TODO later\n');
    let ticks = 0;
    const now = (): number => ticks++ * 5_001;

    // Act
    const report = runQuickChecks(
      root,
      gatesOf(NO_TODO),
      ['src/a.ts', 'src/b.ts'],
      {now}
    );

    // Assert
    expect(report.findings).toEqual([
      {
        gate: 'no-todo',
        message: 'Quick check "no-todo" did not finish within 5 seconds.',
        files: ['src/a.ts', 'src/b.ts'],
        timedOut: true,
      },
    ]);
  });

  it('says a check on one changed file did not finish when the read itself takes it past 5 seconds', () => {
    // Arrange
    write('src/a.ts', 'export const a = 1;\n');
    const times = [0, 0, 5_001];
    let reads = 0;
    const now = (): number => times[Math.min(reads++, 2)] ?? 5_001;

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts'], {now});

    // Assert
    expect(report.findings).toEqual([
      {
        gate: 'no-todo',
        message: 'Quick check "no-todo" did not finish within 5 seconds.',
        files: ['src/a.ts'],
        timedOut: true,
      },
    ]);
  });

  it('checks all of 50 changed files', () => {
    // Arrange
    const files = Array.from(
      {length: 50},
      (_, index) => `src/f${String(index).padStart(2, '0')}.ts`
    );
    for (const file of files) write(file, 'export {};\n');
    write('src/f49.ts', '// TODO in the fiftieth\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), files);

    // Assert
    expect(report.leftOut).toBe(0);
    expect(report.findings.map(finding => finding.message)).toEqual([
      'Remove these matches of /TODO/:\nsrc/f49.ts:1: // TODO in the fiftieth',
    ]);
  });

  it('checks the first 50 of 51 changed files in path order and says one was left out', () => {
    // Arrange
    const files = Array.from(
      {length: 51},
      (_, index) => `src/f${String(index).padStart(2, '0')}.ts`
    );
    for (const file of files) write(file, 'export {};\n');
    write('src/f50.ts', '// TODO in the fifty-first\n');

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), [...files].reverse());

    // Assert
    expect(report).toEqual({findings: [], leftOut: 1});
  });

  it('says nothing about a finding a waiver in force covers', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');
    const waivers = [
      {
        id: 'v_one',
        gate: 'no-todo',
        scope: 'finding',
        rule: 'TODO',
        file: 'src/a.ts',
        text: '// TODO later',
        path: null,
      } as const,
    ];

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts'], {
      waivers,
    });

    // Assert
    expect(report).toEqual({findings: [], leftOut: 0});
  });

  it('still reports the finding no waiver covers, and only that one', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n// TODO sooner\n');
    const waivers = [
      {
        id: 'v_one',
        gate: 'no-todo',
        scope: 'finding',
        rule: 'TODO',
        file: 'src/a.ts',
        text: '// TODO later',
        path: null,
      } as const,
    ];

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts'], {
      waivers,
    });

    // Assert
    expect(report.findings.map(finding => finding.message)).toEqual([
      'Remove these matches of /TODO/:\nsrc/a.ts:2: // TODO sooner',
    ]);
  });

  it('reports a finding when the waiver is for another gate', () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');
    const waivers = [
      {
        id: 'v_other',
        gate: 'no-console',
        scope: 'everywhere',
        rule: null,
        file: null,
        text: null,
        path: null,
      } as const,
    ];

    // Act
    const report = runQuickChecks(root, gatesOf(NO_TODO), ['src/a.ts'], {
      waivers,
    });

    // Assert
    expect(report.findings.map(finding => finding.message)).toEqual([
      'Remove these matches of /TODO/:\nsrc/a.ts:1: // TODO later',
    ]);
  });
});
