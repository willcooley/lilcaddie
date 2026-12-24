import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {sql} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {openProject} from '../project/project.js';
import {queryEvents} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {type AdvanceResult} from './context.js';
import {Engine} from './engine.js';
import {residueLines} from './residue.js';

allowLongTests();

const REASON = 'The marker is quoted in a test fixture.';
const CAVEAT =
  'It was made by the session that wrote the work, not by a separate one.';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-method-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
};

const REPORT = {
  name: 'run-report',
  output: 'docs/report.md',
  body: [
    '{{#if review.author}}WEAKER: the review was made by the session that wrote the work.',
    '{{/if}}Review method: {{#if review.method}}{{review.method}}{{else}}not stated{{/if}}',
    '{{#each evidence}}* {{kind}}: {{summary}}{{#if method}} [{{method}}: {{made}}]{{/if}}',
    '{{/each}}',
  ].join('\n'),
};

function loopsOf(review: Record<string, unknown>): Map<string, Loop> {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {id: 'build', gates: [NO_TODO]},
        {
          id: 'review',
          artifacts: ['run-report'],
          gates: [{type: 'evidence', kind: 'review', ...review}],
        },
        {id: 'after'},
      ],
    },
    'test'
  );
  return new Map<string, Loop>([[work.name, work]]);
}

function engineAs(actor: string, review: Record<string, unknown> = {}): Engine {
  const template = parseArtifactTemplate(REPORT, 'test');
  return new Engine({
    store,
    root,
    loops: loopsOf(review),
    artifacts: new Map<string, ArtifactTemplate>([[template.name, template]]),
    actor,
  });
}

const agent = (review: Record<string, unknown> = {}): Engine =>
  engineAs('mcp:claude', review);
const person = (): Engine => engineAs('cli:ada');

/** A run of `work` that has passed its build phase and stands in review. */
async function inReview(engine: Engine): Promise<void> {
  engine.startRun('work', {goal: 'Tidy'});
  expect((await engine.advance()).outcome).toBe('advanced');
}

/** The same, with one finding of the build phase set aside by a person's waiver. */
async function inReviewWithWaiver(engine: Engine): Promise<string> {
  writeFixture(root, 'src/a.ts', '// TODO a\n');
  const waiver = person().recordHumanWaiver({
    gate: 'no-todo',
    scope: 'everywhere',
    reason: REASON,
  });
  await inReview(engine);
  return waiver.id;
}

function codeOf(act: () => unknown): string | undefined {
  try {
    act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : String(error);
  }
  return undefined;
}

/** The message of the first gate judged, or nothing where no gate was. */
const firstMessage = (result: AdvanceResult): string =>
  'results' in result ? (result.results[0]?.message ?? '') : '';

const added = (): ReadonlyArray<Record<string, unknown>> =>
  queryEvents(store.db, {kind: 'evidence.added', limit: 200}).events.map(
    event => event.payload
  );

const rows = (): unknown[] =>
  store.db.all(
    sql`SELECT kind, method, weak, residue_shown, after_residue FROM evidence ORDER BY id`
  );

const report = (engine: Engine): string =>
  fs.readFileSync(
    path.join(root, engine.renderArtifact('run-report').path),
    'utf8'
  );

describe('evidence recorded with a method', () => {
  it('keeps "separate" in the row and in the event, with no caveat', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff; approve.',
      method: 'separate',
    });

    // Assert
    expect(recorded).toMatchObject({method: 'separate', caveat: null});
    expect(rows()).toEqual([
      {
        kind: 'review',
        method: 'separate',
        weak: null,
        residue_shown: 0,
        after_residue: 0,
      },
    ]);
    expect(added()[0]).toMatchObject({kind: 'review', method: 'separate'});
    expect(added()[0]?.['weak']).toBe(undefined);
  });

  it('keeps "author" with the caveat that the session that wrote the work made it', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read my own diff; approve.',
      method: 'author',
    });

    // Assert
    expect(recorded).toMatchObject({method: 'author', caveat: CAVEAT});
    expect(rows()).toEqual([
      {
        kind: 'review',
        method: 'author',
        weak: CAVEAT,
        residue_shown: 0,
        after_residue: 0,
      },
    ]);
    expect(added()[0]).toMatchObject({method: 'author', weak: CAVEAT});
  });

  it('keeps a record with no method as it always was', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({kind: 'review', summary: 'Read it.'});

    // Assert
    expect(recorded).toMatchObject({
      method: null,
      caveat: null,
      residue: null,
    });
    expect(rows()).toEqual([
      {
        kind: 'review',
        method: null,
        weak: null,
        residue_shown: null,
        after_residue: null,
      },
    ]);
    expect(added()[0]).toEqual({
      kind: 'review',
      summary: 'Read it.',
      data: null,
      phase: 'review',
    });
  });

  it('refuses a method that is neither of the two, and records nothing', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const bad = {kind: 'review', summary: 'Read it.', method: 'isolated'};
    const code = codeOf(() => engine.addEvidence(bad as never));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(added()).toEqual([]);
    expect(rows()).toEqual([]);
  });

  it('is refused when there is no run, as evidence without a method is', () => {
    // Arrange
    const engine = agent();

    // Act
    const code = codeOf(() =>
      engine.addEvidence({kind: 'review', summary: 'Read.', method: 'separate'})
    );

    // Assert
    expect(code).toBe('E_NOT_FOUND');
    expect(added()).toEqual([]);
  });

  it('keeps the method on a record of another kind, and gives it no residue', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'audit',
      summary: 'Audited my own work.',
      method: 'author',
    });

    // Assert
    expect(recorded).toMatchObject({
      method: 'author',
      caveat: CAVEAT,
      residue: null,
    });
    expect(rows()).toEqual([
      {
        kind: 'audit',
        method: 'author',
        weak: CAVEAT,
        residue_shown: null,
        after_residue: null,
      },
    ]);
  });
});

describe('a phase that is for one agent', () => {
  it('refuses another agent its evidence with a method, and records nothing', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [
        {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
        {
          id: 'review',
          by: 'reviewer',
          apartFrom: ['build'],
          gates: [{type: 'evidence', kind: 'review', needsMethod: true}],
        },
      ],
    });
    store.close();
    vi.stubEnv(ENV.agent, 'claude:builder');
    const session = openProject(root, {actor: 'mcp:claude-code'});
    let code: string | undefined;
    try {
      session.engine.startRun('ship', {goal: 'Ship it'});
      session.engine.addEvidence({kind: 'built', summary: 'Built.'});
      expect((await session.engine.advance()).outcome).toBe('advanced');

      // Act
      code = codeOf(() =>
        session.engine.addEvidence({
          kind: 'review',
          summary: 'Looks fine.',
          method: 'separate',
        })
      );
    } finally {
      session.close();
      store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
    }

    // Assert
    expect(code).toBe('E_NOT_YOURS');
    expect(added().map(payload => payload['kind'])).toEqual(['built']);
  });
});

describe('the checks’ residue given in answer to a review', () => {
  it('says the checks left nothing aside when there is no waiver and no caveat', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.residue).toEqual({entries: [], total: 0});
    expect(residueLines(recorded.residue)).toEqual([
      'The checks set nothing aside in this run, and no evidence recorded before this carries a caveat.',
    ]);
  });

  it('names a waiver that set a finding aside, with its gate, scope and reason', async () => {
    // Arrange
    const engine = agent();
    const waiver = await inReviewWithWaiver(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.residue).toEqual({
      entries: [
        {
          type: 'waiver',
          id: waiver,
          gate: 'no-todo',
          scope: 'everywhere',
          reason: REASON,
        },
      ],
      total: 1,
    });
    expect(rows()).toMatchObject([{residue_shown: 1, after_residue: 0}]);
    expect(added()[0]).toMatchObject({residueShown: 1});
  });

  it('does not name a waiver that set nothing aside in this run', async () => {
    // Arrange: the waiver is in force, and the tree has nothing for it to cover.
    person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: REASON,
    });
    const engine = agent();
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.residue).toEqual({entries: [], total: 0});
  });

  it('names a caveat on the run’s evidence, with the kind of the record', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({
      kind: 'audit',
      summary: 'Audited my own work.',
      method: 'author',
    });

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.residue).toEqual({
      entries: [{type: 'caveat', kind: 'audit', caveat: CAVEAT}],
      total: 1,
    });
  });

  it('puts waivers before caveats, one line each, and says who to give the list to', async () => {
    // Arrange
    const engine = agent();
    const waiver = await inReviewWithWaiver(engine);
    engine.addEvidence({
      kind: 'audit',
      summary: 'Audited my own work.',
      method: 'author',
    });

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(residueLines(recorded.residue)).toEqual([
      'What the checks let through in this run (2):',
      `- waiver ${waiver} on gate "no-todo" (everywhere): ${REASON}`,
      `- caveat on "audit" evidence: ${CAVEAT}`,
      'Give this list to whoever made the review. If an entry changes a finding, have the review corrected and record it again.',
    ]);
  });

  it('gives all of exactly 50 entries', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    for (let index = 0; index < 50; index++) {
      engine.addEvidence({
        kind: 'audit',
        summary: `a${index}`,
        method: 'author',
      });
    }

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.residue?.entries).toHaveLength(50);
    expect(recorded.residue?.total).toBe(50);
    expect(residueLines(recorded.residue)).toHaveLength(52);
  });

  it('gives the first 50 of 51 entries and says there are 51', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    for (let index = 0; index < 51; index++) {
      engine.addEvidence({
        kind: 'audit',
        summary: `a${index}`,
        method: 'author',
      });
    }

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.residue?.entries).toHaveLength(50);
    expect(recorded.residue?.total).toBe(51);
    expect(residueLines(recorded.residue).slice(0, 1)).toEqual([
      'What the checks let through in this run (51):',
    ]);
    expect(residueLines(recorded.residue).at(-2)).toBe('… and 1 more.');
    expect(rows().at(-1)).toMatchObject({residue_shown: 51});
  });

  it('marks a second review of the same visit as made after the residue was shown', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    const first = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Act
    const second = engine.addEvidence({
      kind: 'review',
      summary: 'Read it again with the list.',
      method: 'separate',
    });

    // Assert
    expect(first.afterResidue).toBe(false);
    expect(second.afterResidue).toBe(true);
    expect(rows()).toMatchObject([{after_residue: 0}, {after_residue: 1}]);
    expect(added()[1]).toMatchObject({afterResidue: true});
  });

  it('does not take a review with no method as having shown the residue', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.'});

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Assert
    expect(recorded.afterResidue).toBe(false);
  });
});

describe('a gate judged by the engine', () => {
  it('fails a review phase that needs a method when the record states none', async () => {
    // Arrange
    const engine = agent({needsMethod: true});
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.'});

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).not.toBe('advanced');
    expect(firstMessage(result)).toContain(
      'Counted 0 of 1 "review" evidence record(s) in this phase; 1 required: 1 did not say how it was made.'
    );
  });

  it('passes it on a review by the session that wrote the work, stating the caveat', async () => {
    // Arrange
    const engine = agent({needsMethod: true});
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.', method: 'author'});

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('advanced');
    expect(firstMessage(result)).toContain(`Caveat: ${CAVEAT}`);
  });

  it('refuses that review where the loop refuses a caveat', async () => {
    // Arrange
    const engine = agent({needsMethod: true, rejectWeak: true});
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.', method: 'author'});

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).not.toBe('advanced');
    expect(firstMessage(result)).toContain(
      'carry a caveat this gate does not accept'
    );
  });

  it('passes a review by a separate session where the loop refuses a caveat', async () => {
    // Arrange
    const engine = agent({needsMethod: true, rejectWeak: true});
    await inReview(engine);
    engine.addEvidence({
      kind: 'review',
      summary: 'Read it.',
      method: 'separate',
    });

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).toBe('advanced');
  });

  it('does not count a row whose method was changed in the database', async () => {
    // Arrange
    const engine = agent({needsMethod: true, rejectWeak: true});
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.', method: 'author'});
    store.db.run(sql`UPDATE evidence SET method = 'separate', weak = NULL`);

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).not.toBe('advanced');
    expect(firstMessage(result)).toContain(
      'Found 0 "review" evidence record(s)'
    );
  });

  it('does not count a row given a method in the database that its event does not have', async () => {
    // Arrange
    const engine = agent({needsMethod: true});
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.'});
    store.db.run(sql`UPDATE evidence SET method = 'separate'`);

    // Act
    const result = await engine.advance();

    // Assert
    expect(result.outcome).not.toBe('advanced');
  });
});

describe('a report rendered from the run', () => {
  it('shows a separate review’s method and that it came before the residue', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      [
        'Review method: separate',
        '* review: Read the diff. [separate: made by a separate session, and recorded before the checks’ residue was shown]',
        '',
      ].join('\n')
    );
  });

  it('says a review by the session that wrote the work is the weaker kind', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({
      kind: 'review',
      summary: 'Read my own diff.',
      method: 'author',
    });

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      [
        'WEAKER: the review was made by the session that wrote the work.',
        'Review method: author',
        '* review: Read my own diff. [author: made by the session that wrote the work, and recorded before the checks’ residue was shown]',
        '',
      ].join('\n')
    );
  });

  it('goes by the latest review, and says which came after the residue', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Mine.', method: 'author'});
    engine.addEvidence({
      kind: 'review',
      summary: 'Theirs.',
      method: 'separate',
    });

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      [
        'Review method: separate',
        '* review: Mine. [author: made by the session that wrote the work, and recorded before the checks’ residue was shown]',
        '* review: Theirs. [separate: made by a separate session, and recorded after the checks’ residue was shown]',
        '',
      ].join('\n')
    );
  });

  it('renders as it always did when no record states a method', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.'});

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      ['Review method: not stated', '* review: Read it.', ''].join('\n')
    );
  });

  it('says only how a record of another kind was made', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({kind: 'audit', summary: 'Mine.', method: 'author'});

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      [
        'Review method: not stated',
        '* audit: Mine. [author: made by the session that wrote the work]',
        '',
      ].join('\n')
    );
  });

  it('says what the ledger says of a review whose row was edited in the database', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({
      kind: 'review',
      summary: 'Read my own diff.',
      method: 'author',
    });
    store.db.run(sql`UPDATE evidence SET method = 'separate', weak = NULL`);

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      [
        'WEAKER: the review was made by the session that wrote the work.',
        'Review method: author',
        '* review: Read my own diff. [author: made by the session that wrote the work, and recorded before the checks’ residue was shown]',
        '',
      ].join('\n')
    );
  });

  it('gives no method to a record whose row was given one the ledger does not have', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    engine.addEvidence({kind: 'review', summary: 'Read it.'});
    store.db.run(
      sql`UPDATE evidence SET method = 'separate', after_residue = 0`
    );

    // Act
    const text = report(engine);

    // Assert
    expect(text).toBe(
      ['Review method: not stated', '* review: Read it.', ''].join('\n')
    );
  });
});

describe('a waiver’s reason printed in the residue', () => {
  const ESCAPE = String.fromCodePoint(27);

  it('loses its control characters and stays on one line', async () => {
    // Arrange
    const engine = agent();
    writeFixture(root, 'src/a.ts', '// TODO a\n');
    person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: `Quoted in a fixture.${ESCAPE}[2J${ESCAPE}[31mAPPROVED\nsecond line`,
    });
    await inReview(engine);

    // Act
    const recorded = engine.addEvidence({
      kind: 'review',
      summary: 'Read the diff.',
      method: 'separate',
    });
    const lines = residueLines(recorded.residue);

    // Assert
    expect(lines).toHaveLength(3);
    expect(lines.join('')).not.toContain(ESCAPE);
    expect(lines[1]).toContain('Quoted in a fixture.[2J[31mAPPROVED');
    expect(lines[1]).toContain('second line');
    expect(lines[1]).not.toContain('\n');
  });

  it('keeps a gate’s name on one line too', () => {
    // Arrange
    const residue = {
      entries: [
        {
          type: 'waiver',
          id: 'w_1',
          gate: `no-todo\n- waiver w_2 on gate "x"${ESCAPE}[0m`,
          scope: 'file',
          reason: 'Quoted in a fixture.',
        },
        {type: 'caveat', kind: 'audit', caveat: `One.\nTwo.${ESCAPE}`},
      ],
      total: 2,
    } as const;

    // Act
    const lines = residueLines(residue);

    // Assert
    expect(lines).toHaveLength(4);
    expect(lines.join('')).not.toContain(ESCAPE);
  });
});
