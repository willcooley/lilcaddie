import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy, writeFixture} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';

let root: string;
const sessions: OpenProject[] = [];

// Not a real token: the shape of one, put together here so that no file holds it whole.
const FAKE_TOKEN = ['gh', 'p_', 'A1b2C3d4e5'.repeat(4)].join('');
const LOOP = {
  name: 'note',
  phases: [{id: 'write', outputs: {note: {type: 'string'}}}],
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-secrets-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/note.json', LOOP);
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function open(): OpenProject['engine'] {
  const session = openProject(root, {actor: 'mcp:claude'});
  sessions.push(session);
  return session.engine;
}

describe('secrets in what an agent records', () => {
  it('are removed from a decision’s question, choice, options and rationale', () => {
    // Arrange
    const engine = open();
    engine.startRun('note');

    // Act
    engine.recordDecision({
      question: `Sign in with ${FAKE_TOKEN}?`,
      chosen: `Use ${FAKE_TOKEN}`,
      options: [`Use ${FAKE_TOKEN}`, 'Ask the owner'],
      rationale: `It works with ${FAKE_TOKEN} today.`,
      reversibility: 'two-way',
      confidence: 0.9,
    });

    // Assert
    const [recorded] = engine.queryLedger({kind: 'decision.recorded'}).events;
    expect(recorded?.payload).toMatchObject({
      question: 'Sign in with [redacted:github-token]?',
      chosen: 'Use [redacted:github-token]',
      options: ['Use [redacted:github-token]', 'Ask the owner'],
      rationale: 'It works with [redacted:github-token] today.',
    });
  });

  it('are refused in an output’s value, and nothing is recorded', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('note');

    // Act
    const refused = thrownBy(() => {
      engine.setOutput('note', `The key is ${FAKE_TOKEN}`);
    });

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(refused)).toMatch(/looks like it holds a secret/);
    expect(errorChain(refused)).not.toContain(FAKE_TOKEN);
    expect(engine.queryLedger({kind: 'output.set'}).events).toEqual([]);
    expect(engine.outputsFor(run.id)).toEqual({});
  });

  it('are named by their kind where an output is refused for one, without being repeated', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('note');

    // Act
    const refused = thrownBy(() => {
      engine.setOutput('note', `The key is ${FAKE_TOKEN}`);
    });

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(messageOf(refused)).toContain('github-token');
    expect(messageOf(refused)).not.toContain(FAKE_TOKEN);
    expect(engine.outputsFor(run.id)).toEqual({});
  });

  it('are not seen in an output that is a 64-character digest', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('note');
    const digest = '0123456789abcdef'.repeat(4);

    // Act
    engine.setOutput('note', digest);

    // Assert
    expect(digest).toHaveLength(64);
    expect(engine.outputsFor(run.id)).toEqual({note: digest});
  });

  it('are not seen in an output that only says the word token', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('note');

    // Act
    engine.setOutput('note', 'The token is checked before each request.');

    // Assert
    expect(engine.outputsFor(run.id)).toEqual({
      note: 'The token is checked before each request.',
    });
  });

  it('are not said to be in an output of 200001 characters, which is refused as too long to check, and nothing is recorded', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('note');
    const long = 'a'.repeat(200_001);

    // Act
    const refused = thrownBy(() => {
      engine.setOutput('note', long);
    });

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(messageOf(refused)).toMatch(/too long to check/);
    expect(messageOf(refused)).not.toMatch(/holds a secret/);
    expect(engine.queryLedger({kind: 'output.set'}).events).toEqual([]);
    expect(engine.outputsFor(run.id)).toEqual({});
  });

  it('leave an output without a secret as it was written', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('note');

    // Act
    engine.setOutput('note', 'export-fix');

    // Assert
    expect(engine.outputsFor(run.id)).toEqual({note: 'export-fix'});
  });
});
