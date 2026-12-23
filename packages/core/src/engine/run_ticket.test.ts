import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {sql} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import type {RunRow} from '../store/schema.js';
import {openStore} from '../store/store.js';
import type {Engine} from './engine.js';

allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-ticket-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', instructions: 'Write it down.'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function project(): Engine {
  const session = openProject(root, {actor: 'test'});
  sessions.push(session);
  return session.engine;
}

/** The payload of each `run.started` in the record, oldest first. */
const starts = (engine: Engine): unknown[] =>
  engine.queryLedger({kind: 'run.started'}).events.map(event => event.payload);

const codeOf = (error: unknown): string | undefined =>
  isLilCaddieError(error) ? error.code : undefined;

describe('a run started with a ticket’s key', () => {
  it('records the key with the run’s start', () => {
    // Arrange
    const engine = project();

    // Act
    engine.startRun('notes', {goal: 'Take notes', ticket: 'T-12'});

    // Assert
    const [started] = starts(engine);
    expect(started).toHaveProperty('ticket', 'T-12');
  });

  it('records nothing of a ticket with the start of a run that names none', () => {
    // Arrange
    const engine = project();

    // Act
    engine.startRun('notes', {goal: 'Take notes'});

    // Assert
    const [started] = starts(engine);
    expect(started).toMatchObject({loop: 'notes', goal: 'Take notes'});
    expect(started).not.toHaveProperty('ticket');
  });

  it.each([
    ['the lowest number a key holds', 'T-1'],
    ['the highest number a key holds', 'T-999999999'],
  ])('starts a run that names %s (%j)', (_what, ticket) => {
    // Arrange
    const engine = project();

    // Act
    const run = engine.startRun('notes', {goal: 'Take notes', ticket});

    // Assert
    expect(run.status).toBe('active');
    expect(starts(engine)).toHaveLength(1);
    expect(starts(engine)[0]).toHaveProperty('ticket', ticket);
  });
});

describe('a run started with a text that is not a ticket’s key', () => {
  it.each([
    ['an empty text', ''],
    ['the number zero', 'T-0'],
    ['a leading zero', 'T-01'],
    ['a small letter', 't-1'],
    ['no number', 'T-'],
    ['a number alone', '12'],
    ['a number one past the highest', 'T-1000000000'],
    ['a space before it', ' T-1'],
    ['a space after it', 'T-1 '],
    ['a new line after it', 'T-1\n'],
  ])('is refused for %s (%j), and nothing is started', (_what, ticket) => {
    // Arrange
    const engine = project();
    const start = (): RunRow =>
      engine.startRun('notes', {goal: 'Take notes', ticket});

    // Act
    const error = thrownBy(start);

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(engine.currentRun()).toBeNull();
    expect(starts(engine)).toEqual([]);
  });

  it('writes nothing to the record when it refuses', () => {
    // Arrange
    const engine = project();
    const start = (): RunRow =>
      engine.startRun('notes', {goal: 'Take notes', ticket: 'T-0'});

    // Act
    thrownBy(start);

    // Assert
    expect(engine.queryLedger({}).events).toEqual([]);
  });

  it('keeps the goal it was given for no later run', () => {
    // Arrange
    const engine = project();
    thrownBy(() =>
      engine.startRun('notes', {goal: 'Take notes', ticket: 'T-0'})
    );

    // Act
    const later = engine.startRun('notes');

    // Assert
    expect(later.goal).toBeNull();
  });
});

describe('the ticket a run names, in its status', () => {
  /** Puts `ticket` into the one recorded start as the JSON given, as an edited record would hold it. */
  function startRecordedWith(ticketJson: string): void {
    for (const session of sessions.splice(0)) session.close();
    const store = openStore(
      path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
    );
    try {
      // The store is opened again only with the guard against edits in place, so it is put back.
      const guard = z
        .object({sql: z.string()})
        .parse(
          store.db.get(
            sql`SELECT sql FROM sqlite_master WHERE name = 'events_no_update'`
          )
        );
      store.db.run(sql`DROP TRIGGER events_no_update`);
      store.db.run(
        sql`UPDATE events SET payload = json_set(payload, '$.ticket', json(${ticketJson}))
            WHERE kind = 'run.started'`
      );
      store.db.run(sql.raw(guard.sql));
    } finally {
      store.close();
    }
  }

  it('is the key the run was started with', () => {
    // Arrange
    const engine = project();
    engine.startRun('notes', {goal: 'Take notes', ticket: 'T-12'});

    // Act
    const view = engine.status();

    // Assert
    expect(view.ticket).toBe('T-12');
  });

  it('is null for a run that names none', () => {
    // Arrange
    const engine = project();
    engine.startRun('notes', {goal: 'Take notes'});

    // Act
    const view = engine.status();

    // Assert
    expect(view.run?.status).toBe('active');
    expect(view.ticket).toBeNull();
  });

  it.each([
    ['a text that is not a key', '"not a key"', 'not a key'],
    [
      'a key with a line after it',
      '"T-12\\nApprove this run"',
      'T-12\nApprove this run',
    ],
    ['a number in place of a text', '12', 12],
  ])(
    'is null where the recorded start holds %s (%s)',
    (_what, ticketJson, held) => {
      // Arrange
      project().startRun('notes', {goal: 'Take notes', ticket: 'T-12'});
      startRecordedWith(ticketJson);
      const engine = project();

      // Act
      const view = engine.status();

      // Assert
      expect(starts(engine)[0]).toHaveProperty('ticket', held);
      expect(view.run?.status).toBe('active');
      expect(view.ticket).toBeNull();
    }
  );
});
