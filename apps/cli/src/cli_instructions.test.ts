import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-instructions-'));
  clearLilCaddieEnv();
  write('.lilcaddie/loops/reviewing.json', {
    name: 'reviewing',
    phases: [
      {
        id: 'review',
        reviewer: {
          template: 'review-instructions',
          spec: 'docs/work/spec.md',
          document: 'docs/work/review.md',
          exclude: ['docs/work'],
        },
        gates: [{type: 'instructed'}],
      },
    ],
  });
  write('.lilcaddie/artifacts/review-instructions.json', {
    output: '.lilcaddie/reports/{{run.id}}/{{phase}}-instructions.md',
    template: 'review-instructions.md',
  });
  write(
    '.lilcaddie/artifacts/review-instructions.md',
    'Fingerprint {{fingerprint}}\n{{spec.text}}\n{{change.text}}\n'
  );
  write('.gitignore', '.lilcaddie/state/\n');
  write('src/app.txt', 'v1\n');
  write(
    'docs/work/spec.md',
    '# Spec\n\n- **AC-1** WHEN asked THE SYSTEM SHALL answer.\n'
  );
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-q', '-m', 'start');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function write(relative: string, content: unknown): void {
  writeFixture(root, relative, content);
}

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

function startReview(): string {
  const session = openProject(root);
  try {
    return session.engine.startRun('reviewing').id;
  } finally {
    session.close();
  }
}

describe('instructions issue', () => {
  it('writes the instructions and says where they are and what to hand over', async () => {
    // Arrange
    const runId = startReview();
    write('src/app.txt', 'v2\n');

    // Act
    const issued = await lilcaddie('instructions', 'issue');

    // Assert
    expect(issued.code).toBe(EXIT_OK);
    expect(issued.out).toContain(
      `.lilcaddie/reports/${runId}/review-instructions.md`
    );
    expect(issued.out).toContain('has not seen the work');
    expect(issued.out).toContain('fresh session or subagent');
  });

  it('says there is no run where none is live', async () => {
    // Arrange
    write('src/app.txt', 'v2\n');

    // Act
    const issued = await lilcaddie('instructions', 'issue');

    // Assert
    expect(issued.code).toBe(EXIT_ERROR);
    expect(issued.err).toContain('There is no current run.');
  });
});

describe('instructions show', () => {
  it('prints the instructions last issued, exactly as they were written', async () => {
    // Arrange
    const runId = startReview();
    write('src/app.txt', 'v2\n');
    await lilcaddie('instructions', 'issue');
    const written = fs.readFileSync(
      path.join(root, '.lilcaddie', 'reports', runId, 'review-instructions.md'),
      'utf8'
    );

    // Act
    const shown = await lilcaddie('instructions', 'show', '--run', runId);

    // Assert
    expect(shown.code).toBe(EXIT_OK);
    expect(`${shown.out}\n`).toBe(written);
  });

  it('prints those of the current run when no run is named', async () => {
    // Arrange
    const runId = startReview();
    write('src/app.txt', 'v2\n');
    await lilcaddie('instructions', 'issue');
    const written = fs.readFileSync(
      path.join(root, '.lilcaddie', 'reports', runId, 'review-instructions.md'),
      'utf8'
    );

    // Act
    const shown = await lilcaddie('instructions', 'show');

    // Assert
    expect(shown.code).toBe(EXIT_OK);
    expect(`${shown.out}\n`).toBe(written);
  });

  it('asks for a run to be named when none is named and none is current', async () => {
    // Arrange: a repository with no run started

    // Act
    const shown = await lilcaddie('instructions', 'show');

    // Assert
    expect(shown.code).not.toBe(EXIT_OK);
    expect(shown.err).toContain('There is no current run');
    expect(shown.err).toContain('--run <run-id>');
  });

  it('says so when a run issued none', async () => {
    // Arrange
    const runId = startReview();

    // Act
    const shown = await lilcaddie('instructions', 'show', '--run', runId);

    // Assert
    expect(shown.code).toBe(EXIT_OK);
    expect(shown.out).toBe(`No instructions were issued in run ${runId}.`);
  });
});
