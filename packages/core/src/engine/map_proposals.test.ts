import {eq, sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {canonicalJson, isLilCaddieError, newId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import type {PackRule} from '../architecture/rules.js';
import type {ArchitectureView, ProjectRules} from '../architecture/view.js';
import {appendEvent, verifyChain} from '../store/ledger.js';
import {decisions, events} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';
import {approvedNotes, ruleTexts} from './map_proposals.js';
import {fingerprintOf, requireSource} from './rule_check.js';

allowLongTests();

let root: string;
let store: Store;
let engine: Engine;

beforeEach(async () => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-proposals-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  engine = new Engine({store, root, loops: new Map(), actor: 'mcp:claude'});
  writeFixture(root, 'package.json', {name: 'shop'});
  writeFixture(root, 'AGENTS.md', '- **R-1** Never cast.\n');
  writeFixture(root, 'src/orders.ts', 'export const orders = 1;\n');
  await engine.refreshCodeMap();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function shown(part?: string): ArchitectureView {
  const answer = engine.architectureOf(part);
  if (answer.state !== 'part') throw new Error(`answered ${answer.state}`);
  return answer;
}

const EXPLANATION = {
  kind: 'explanation',
  part: 'module:src',
  text: 'It takes orders.',
} as const;

describe('a proposal for the map', () => {
  it('waits for a person, its text kept off the map', () => {
    // Arrange
    const draft = EXPLANATION;

    // Act
    engine.proposeForMap(draft);

    // Assert
    const answer = shown('module:src');
    expect(answer.explanation).toBeNull();
    expect(answer.waiting).toBe(1);
    expect(JSON.stringify(answer).includes('It takes orders.')).toBe(false);
    expect(engine.mapProposals()).toMatchObject([
      {subject: 'explanation of module:src', text: 'It takes orders.'},
    ]);
  });

  it('is taken without a look at who approved the rule packs, where it is no reading of a rule', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/standards/packs/orders.json', {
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
    store.db.run(sql`DROP TABLE standard_signoffs`);

    // Act
    engine.proposeForMap(EXPLANATION);

    // Assert
    expect(engine.mapProposals()).toMatchObject([
      {subject: 'explanation of module:src', text: 'It takes orders.'},
    ]);
  });

  it('is shown once a person approves it, and nothing goes to memory', () => {
    // Arrange
    const {id} = engine.proposeForMap(EXPLANATION);

    // Act
    engine.approveDecision(id, {by: 'ada'});

    // Assert
    expect(shown('module:src')).toMatchObject({
      explanation: {
        basis: 'written',
        text: 'It takes orders.',
        by: 'ada',
        outdated: false,
      },
      waiting: 0,
    });
    expect(engine.recall()).toEqual([]);
    expect(verifyChain(store.db)).toMatchObject({ok: true});
  });

  it('is not shown when a person rejects it', () => {
    // Arrange
    const {id} = engine.proposeForMap(EXPLANATION);

    // Act
    engine.rejectDecision(id);

    // Assert
    expect(shown('module:src')).toMatchObject({explanation: null, waiting: 0});
  });

  it('cannot be approved by an agent, and stays unapproved', () => {
    // Arrange
    const {id} = engine.proposeForMap(EXPLANATION);
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const error = thrownBy(() => {
      engine.approveDecision(id);
    });

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
    expect(shown('module:src')).toMatchObject({explanation: null, waiting: 1});
  });

  it('is marked as possibly out of date once a file it describes changes', async () => {
    // Arrange
    const {id} = engine.proposeForMap(EXPLANATION);
    engine.approveDecision(id);
    writeFixture(root, 'src/orders.ts', 'export const orders = 2_000;\n');

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(shown('module:src').explanation?.outdated).toBe(true);
  });

  it('may hold 2,000 characters', () => {
    // Arrange
    const draft = {...EXPLANATION, text: 'a'.repeat(2_000)};

    // Act
    engine.proposeForMap(draft);

    // Assert
    expect(engine.mapProposals()).toHaveLength(1);
  });

  it('is refused at 2,001 characters, stating the limit, with nothing kept', () => {
    // Arrange
    const draft = {...EXPLANATION, text: 'a'.repeat(2_001)};
    const before = engine.ledgerHead();

    // Act
    const error = thrownBy(() => engine.proposeForMap(draft));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('2,000');
    expect(engine.ledgerHead()).toBe(before);
  });

  it('counts the text of every step of a walkthrough toward the limit', () => {
    // Arrange
    const step = {part: 'module:src', text: 'a'.repeat(1_001)};

    // Act
    const error = thrownBy(() =>
      engine.proposeForMap({kind: 'walkthrough', steps: [step, step]})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.mapProposals()).toEqual([]);
  });

  it('is refused for a part that does not exist, with nothing kept', () => {
    // Arrange
    const draft = {...EXPLANATION, part: 'module:gone'};

    // Act
    const error = thrownBy(() => engine.proposeForMap(draft));

    // Assert
    expect(isLilCaddieError(error, 'E_NOT_FOUND')).toBe(true);
    expect(engine.mapProposals()).toEqual([]);
  });

  it('is refused while another on the same subject waits', () => {
    // Arrange
    engine.proposeForMap(EXPLANATION);

    // Act
    const error = thrownBy(() =>
      engine.proposeForMap({...EXPLANATION, text: 'Another.'})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.mapProposals().map(one => one.text)).toEqual([
      'It takes orders.',
    ]);
  });

  it('replaces the earlier text of the same subject once approved', () => {
    // Arrange
    engine.approveDecision(engine.proposeForMap(EXPLANATION).id);
    const later = engine.proposeForMap({...EXPLANATION, text: 'It ships too.'});

    // Act
    engine.approveDecision(later.id);

    // Assert
    expect(shown('module:src').explanation?.text).toBe('It ships too.');
  });
});

describe('an approved feature', () => {
  it('is listed with the application and opens as the files that carry it', () => {
    // Arrange
    const {id} = engine.proposeForMap({
      kind: 'feature',
      name: 'Take orders',
      text: 'A customer orders.',
      files: ['src/orders.ts'],
    });

    // Act
    engine.approveDecision(id);

    // Assert
    expect(shown().features.map(one => [one.id, one.name])).toEqual([
      ['feature:take-orders', 'Take orders'],
    ]);
    const opened = shown('feature:take-orders');
    expect(opened.parts.map(one => one.id)).toEqual(['file:src/orders.ts']);
    expect(opened.explanation?.text).toBe('A customer orders.');
  });

  it('cannot name a file that is not in the application', () => {
    // Arrange
    const draft = {
      kind: 'feature',
      name: 'Ghost',
      text: 'Nothing.',
      files: ['src/ghost.ts'],
    } as const;

    // Act
    const error = thrownBy(() => engine.proposeForMap(draft));

    // Assert
    expect(isLilCaddieError(error, 'E_NOT_FOUND')).toBe(true);
    expect(engine.mapProposals()).toEqual([]);
  });
});

describe('an approved explanation of the application', () => {
  const OF_APP = {
    kind: 'explanation',
    part: 'app',
    text: 'It is a shop.',
  } as const;
  const isOutdated = () => shown().explanation?.outdated;

  it('is not out of date once a file of it changes', async () => {
    // Arrange
    engine.approveDecision(engine.proposeForMap(OF_APP).id);
    writeFixture(root, 'src/orders.ts', 'export const orders = 2_000;\n');

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(isOutdated()).toBe(false);
  });

  it('is possibly out of date once a package comes', async () => {
    // Arrange
    engine.approveDecision(engine.proposeForMap(OF_APP).id);
    writeFixture(root, 'pay/package.json', {name: 'pay'});
    writeFixture(root, 'pay/card.ts', 'export const card = 1;\n');

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(isOutdated()).toBe(true);
  });

  it('is possibly out of date once one package starts to import from another', async () => {
    // Arrange
    writeFixture(root, 'pay/package.json', {name: 'pay'});
    writeFixture(root, 'pay/card.ts', 'export const card = 1;\n');
    await engine.refreshCodeMap();
    engine.approveDecision(engine.proposeForMap(OF_APP).id);
    writeFixture(
      root,
      'src/orders.ts',
      "import {card} from '../pay/card.js';\nexport const orders = card;\n"
    );

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(isOutdated()).toBe(true);
  });

  it.each([
    ['nothing changed', 'export const orders = 1;\n', false],
    ['a file changed', 'export const orders = 2_000;\n', true],
  ])(
    'kept by 0.1.12 with the hash of every file, once %s, is possibly out of date: %s',
    async (_what, source, expected) => {
      // Arrange
      const {graph} = requireSource(store.db);
      const id = newId('decision');
      store.write(tx => {
        const recorded = appendEvent(tx, {
          kind: 'decision.recorded',
          actor: 'mcp:claude',
          payload: {id, draft: OF_APP, describes: fingerprintOf(graph)},
        });
        tx.insert(decisions)
          .values({
            id,
            runId: null,
            phase: null,
            source: 'map',
            question: 'Show this?',
            chosen: OF_APP.text,
            options: canonicalJson(['approve', 'reject']),
            rationale: 'Written by an agent.',
            reversibility: 'two-way',
            confidence: 0,
            status: 'pending-approval',
            rule: 'map:explanation of app',
            eventSeq: recorded.seq,
            createdAt: recorded.createdAt,
          })
          .run();
      });
      engine.approveDecision(id);
      writeFixture(root, 'src/orders.ts', source);

      // Act
      await engine.refreshCodeMap();

      // Assert
      expect(isOutdated()).toBe(expected);
    }
  );
});

describe('an approved walkthrough', () => {
  it('is shown with its steps in order', () => {
    // Arrange
    const steps = [
      {part: 'module:src', text: 'An order arrives.'},
      {part: 'file:src/orders.ts', text: 'It is kept.'},
    ];
    const {id} = engine.proposeForMap({kind: 'walkthrough', steps});

    // Act
    engine.approveDecision(id);

    // Assert
    expect(shown().walkthrough).toEqual({steps, outdated: false});
  });
});

describe('an approved reading of a rule', () => {
  it('that says broken is shown as broken, as an agent’s reading, with its place', () => {
    // Arrange
    const {id} = engine.proposeForMap({
      kind: 'reading',
      rule: 'R-1',
      verdict: 'broken',
      text: 'It casts what it read.',
      file: 'src/orders.ts',
      line: 1,
    });

    // Act
    engine.approveDecision(id);

    // Assert
    expect(shown().rules).toMatchObject([
      {
        id: 'R-1',
        state: 'broken',
        judgedBy: 'agent',
        places: [{file: 'src/orders.ts', line: 1}],
        reading: 'It casts what it read.',
      },
    ]);
  });

  it('that says met leaves the rule not checked by a tool', () => {
    // Arrange
    const {id} = engine.proposeForMap({
      kind: 'reading',
      rule: 'R-1',
      verdict: 'met',
      text: 'I found no cast.',
    });

    // Act
    engine.approveDecision(id);

    // Assert
    expect(shown().rules).toMatchObject([
      {
        id: 'R-1',
        state: 'not-checked',
        judgedBy: 'agent',
        reading: 'I found no cast.',
      },
    ]);
  });
});

describe('the limits of a proposal', () => {
  const FEATURE = {
    kind: 'feature',
    name: 'Take orders',
    text: 'A customer orders.',
    files: ['src/orders.ts'],
  } as const;
  const STEP = {part: 'module:src', text: 'It runs.'};
  const READING = {
    kind: 'reading',
    rule: 'R-1',
    verdict: 'broken',
    text: 'It casts.',
  } as const;

  it('let a feature name 200 files', () => {
    // Arrange
    const files = Array.from({length: 200}, () => 'src/orders.ts');

    // Act
    engine.proposeForMap({...FEATURE, files});

    // Assert
    expect(engine.mapProposals()).toHaveLength(1);
  });

  it('refuse a feature of 201 files, stating the limit, with nothing kept', () => {
    // Arrange
    const files = Array.from({length: 201}, () => 'src/orders.ts');

    // Act
    const error = thrownBy(() => engine.proposeForMap({...FEATURE, files}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('at most 200 files');
    expect(engine.mapProposals()).toEqual([]);
  });

  it('let the name of a feature have 100 characters', () => {
    // Arrange
    const name = 'a'.repeat(100);

    // Act
    engine.proposeForMap({...FEATURE, name});

    // Assert
    expect(engine.mapProposals()).toHaveLength(1);
  });

  it('refuse a name of 101 characters, stating the limit, with nothing kept', () => {
    // Arrange
    const name = 'a'.repeat(101);

    // Act
    const error = thrownBy(() => engine.proposeForMap({...FEATURE, name}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('at most 100 characters');
    expect(engine.mapProposals()).toEqual([]);
  });

  it('let a walkthrough have 20 steps', () => {
    // Arrange
    const steps = Array.from({length: 20}, () => STEP);

    // Act
    engine.proposeForMap({kind: 'walkthrough', steps});

    // Assert
    expect(engine.mapProposals()).toHaveLength(1);
  });

  it('refuse a walkthrough of 21 steps, stating the limit, with nothing kept', () => {
    // Arrange
    const steps = Array.from({length: 21}, () => STEP);

    // Act
    const error = thrownBy(() =>
      engine.proposeForMap({kind: 'walkthrough', steps})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('at most 20 steps');
    expect(engine.mapProposals()).toEqual([]);
  });

  it('refuse a name that holds no letter or digit, with nothing kept', () => {
    // Arrange
    const name = '—!';

    // Act
    const error = thrownBy(() => engine.proposeForMap({...FEATURE, name}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.mapProposals()).toEqual([]);
  });

  it('refuse a reading of a rule the project does not have, with nothing kept', () => {
    // Arrange
    const rule = 'R-9';

    // Act
    const error = thrownBy(() => engine.proposeForMap({...READING, rule}));

    // Assert
    expect(isLilCaddieError(error, 'E_NOT_FOUND')).toBe(true);
    expect(engine.mapProposals()).toEqual([]);
  });

  it('refuse a rule of 301 characters without repeating it, with nothing kept', () => {
    // Arrange
    const rule = 'R'.repeat(301);

    // Act
    const error = thrownBy(() => engine.proposeForMap({...READING, rule}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('300');
    expect(String(error)).not.toContain('RRR');
    expect(engine.mapProposals()).toEqual([]);
  });

  it('take a rule of 300 characters for one the project may have', () => {
    // Arrange
    const rule = 'R'.repeat(300);

    // Act
    const error = thrownBy(() => engine.proposeForMap({...READING, rule}));

    // Assert
    expect(isLilCaddieError(error, 'E_NOT_FOUND')).toBe(true);
  });

  it('refuse a line that is given without a file, with nothing kept', () => {
    // Arrange
    const line = 1;

    // Act
    const error = thrownBy(() => engine.proposeForMap({...READING, line}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.mapProposals()).toEqual([]);
  });

  it.each([
    ['ends', 'const a = 1;\nconst b = 2;\n'],
    ['does not end', 'const a = 1;\nconst b = 2;'],
  ])(
    'let a reading name the last line of a file that %s with a line break',
    async (_how, source) => {
      // Arrange
      writeFixture(root, 'src/two.ts', source);
      await engine.refreshCodeMap();

      // Act
      engine.proposeForMap({...READING, file: 'src/two.ts', line: 2});

      // Assert
      expect(engine.mapProposals().map(one => one.text)).toEqual([
        'broken at src/two.ts:2: It casts.',
      ]);
    }
  );

  it.each([
    ['ends', 'const a = 1;\nconst b = 2;\n'],
    ['does not end', 'const a = 1;\nconst b = 2;'],
  ])(
    'refuse the line after the last of a file that %s with a line break, with nothing kept',
    async (_how, source) => {
      // Arrange
      writeFixture(root, 'src/two.ts', source);
      await engine.refreshCodeMap();

      // Act
      const error = thrownBy(() =>
        engine.proposeForMap({...READING, file: 'src/two.ts', line: 3})
      );

      // Assert
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(engine.mapProposals()).toEqual([]);
    }
  );

  it('keep a secret out of what a person is shown', () => {
    // Arrange
    const text = 'It connects with DB_PASSWORD=correct4horse9battery';

    // Act
    engine.proposeForMap({...EXPLANATION, text});

    // Assert
    expect(engine.mapProposals().map(one => one.text)).toEqual([
      'It connects with DB_PASSWORD=[redacted:named-secret]',
    ]);
  });
});

describe('approved text whose record was edited', () => {
  beforeEach(() => {
    engine.approveDecision(engine.proposeForMap(EXPLANATION).id);
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db
      .update(events)
      .set({actor: 'someone-else'})
      .where(eq(events.kind, 'decision.recorded'))
      .run();
  });

  it('is not shown: the map refuses, naming the record as damaged', () => {
    // Arrange
    const part = 'module:src';

    // Act
    const error = thrownBy(() => engine.architectureOf(part));

    // Assert
    expect(isLilCaddieError(error, 'E_INVARIANT')).toBe(true);
  });

  it('does not stop new text being proposed on the same subject', () => {
    // Arrange
    const draft = {...EXPLANATION, text: 'It ships too.'};

    // Act
    engine.proposeForMap(draft);

    // Assert
    expect(engine.mapProposals().map(one => one.text)).toEqual([
      'It ships too.',
    ]);
  });

  it('does not stop text being proposed on another subject', () => {
    // Arrange
    const draft = {...EXPLANATION, part: 'app', text: 'It is a shop.'};

    // Act
    engine.proposeForMap(draft);

    // Assert
    expect(engine.mapProposals().map(one => one.text)).toEqual([
      'It is a shop.',
    ]);
  });

  it('is not read once newer text on the subject is approved', () => {
    // Arrange
    const {id} = engine.proposeForMap({...EXPLANATION, text: 'It ships too.'});

    // Act
    engine.approveDecision(id);

    // Assert
    expect(shown('module:src').explanation?.text).toBe('It ships too.');
  });
});

describe('approved text on many subjects', () => {
  async function approveReadings(count: number): Promise<void> {
    const rules = Array.from({length: count}, (_, at) => `R-${at + 1}`);
    writeFixture(
      root,
      'AGENTS.md',
      rules.map(rule => `- **${rule}** Never cast.\n`).join('')
    );
    await engine.refreshCodeMap();
    const [first = '', ...others] = rules;
    const draftOn = (rule: string) =>
      ({
        kind: 'reading',
        rule,
        verdict: 'met',
        text: 'I found no cast.',
      }) as const;
    const {id} = engine.proposeForMap(draftOn(first));
    engine.approveDecision(id);
    // The others are kept as the engine keeps them, but in one write.
    store.write(tx => {
      for (const rule of others) {
        const decision = {
          id: newId('decision'),
          source: 'map',
          question: `Show this on the architecture map as the reading of ${rule}?`,
          chosen: 'met: I found no cast.',
          rationale: 'Written by mcp:claude, and checked by nobody yet.',
          rule: `map:reading of ${rule}`,
        } as const;
        const recorded = appendEvent(tx, {
          kind: 'decision.recorded',
          actor: 'mcp:claude',
          payload: {
            ...decision,
            status: 'pending-approval',
            draft: draftOn(rule),
            describes: 'the source as it was',
          },
        });
        const answered = appendEvent(tx, {
          kind: 'decision.approved',
          actor: 'cli:ada',
          payload: {id: decision.id, note: null, by: 'ada'},
        });
        tx.insert(decisions)
          .values({
            ...decision,
            runId: null,
            phase: null,
            options: canonicalJson(['approve', 'reject']),
            reversibility: 'two-way',
            confidence: 0,
            status: 'approved',
            resolvedBy: 'ada',
            resolvedAt: answered.createdAt,
            eventSeq: recorded.seq,
            createdAt: recorded.createdAt,
          })
          .run();
      }
    });
  }

  it('leaves nothing out while there is room', async () => {
    // Arrange
    await approveReadings(1);
    const {graph} = requireSource(store.db);

    // Act
    const notes = approvedNotes(store.db, graph);

    // Assert
    expect(notes.readings.size).toBe(1);
    expect(notes).toMatchObject({leftOut: 0});
  });

  it('past 500 subjects says how many were left out', async () => {
    // Arrange
    await approveReadings(501);
    const {graph} = requireSource(store.db);

    // Act
    const notes = approvedNotes(store.db, graph);

    // Assert
    expect(notes.readings.size).toBe(500);
    expect(notes).toMatchObject({leftOut: 1});
  });
});

describe('a secret in a proposal', () => {
  const SECRET = 'It connects with DB_PASSWORD=correct4horse9battery';
  const KEPT = 'It connects with DB_PASSWORD=[redacted:named-secret]';

  it.each([
    [
      'the text of a feature',
      {
        kind: 'feature',
        name: 'Take orders',
        text: SECRET,
        files: ['src/orders.ts'],
      },
      `Take orders: ${KEPT}\nFiles:\n- src/orders.ts`,
    ],
    [
      'a step of a walkthrough',
      {kind: 'walkthrough', steps: [{part: 'module:src', text: SECRET}]},
      `1. module:src: ${KEPT}`,
    ],
    [
      'a reading of a rule',
      {kind: 'reading', rule: 'R-1', verdict: 'met', text: SECRET},
      `met: ${KEPT}`,
    ],
    [
      'the name of a feature',
      {
        kind: 'feature',
        name: 'Orders DB_PASSWORD=correct4horse9battery',
        text: 'A customer orders.',
        files: ['src/orders.ts'],
      },
      'Orders DB_PASSWORD=[redacted:named-secret]: A customer orders.\nFiles:\n- src/orders.ts',
    ],
  ] as const)('is kept out of %s', (_what, draft, text) => {
    // Arrange
    const secret = 'correct4horse9battery';

    // Act
    engine.proposeForMap(draft);

    // Assert
    expect(engine.mapProposals().map(one => one.text)).toEqual([text]);
    const recorded = store.db.select().from(events).all();
    expect(JSON.stringify(recorded)).not.toContain(secret);
  });
});

describe('approved text on what has changed since', () => {
  beforeEach(async () => {
    writeFixture(root, 'store/db.ts', 'export const db = 1;\n');
    await engine.refreshCodeMap();
  });

  const approve = (draft: Parameters<Engine['proposeForMap']>[0]): void => {
    engine.approveDecision(engine.proposeForMap(draft).id);
  };
  const FEATURE = {
    kind: 'feature',
    name: 'Take orders',
    text: 'A customer orders.',
    files: ['src/orders.ts'],
  } as const;
  const WALKTHROUGH = {
    kind: 'walkthrough',
    steps: [{part: 'file:src/orders.ts', text: 'An order arrives.'}],
  } as const;
  const READING = {
    kind: 'reading',
    rule: 'R-1',
    verdict: 'met',
    text: 'I found no cast.',
  } as const;
  const featureOutdated = () =>
    shown('feature:take-orders').explanation?.outdated;
  const walkthroughOutdated = () => shown().walkthrough?.outdated;
  const readingOutdated = () =>
    shown().rules.find(rule => rule.id === 'R-1')?.outdated;

  it.each([
    ['a feature', 'src/orders.ts', true, FEATURE, featureOutdated],
    ['a feature', 'store/db.ts', false, FEATURE, featureOutdated],
    ['a walkthrough', 'src/orders.ts', true, WALKTHROUGH, walkthroughOutdated],
    ['a walkthrough', 'store/db.ts', false, WALKTHROUGH, walkthroughOutdated],
    [
      'a rule read without naming a file',
      'store/db.ts',
      true,
      READING,
      readingOutdated,
    ],
    [
      'a rule read in src/orders.ts',
      'src/orders.ts',
      true,
      {...READING, file: 'src/orders.ts'},
      readingOutdated,
    ],
    [
      'a rule read in src/orders.ts',
      'store/db.ts',
      false,
      {...READING, file: 'src/orders.ts'},
      readingOutdated,
    ],
  ])(
    'about %s: after a change to %s, possibly out of date is %s',
    async (_what, file, expected, draft, outdated) => {
      // Arrange
      approve(draft);
      writeFixture(root, file, 'export const changed = 1;\n');

      // Act
      await engine.refreshCodeMap();

      // Assert
      expect(outdated()).toBe(expected);
    }
  );
});

describe('the proposals that wait', () => {
  const APP = {...EXPLANATION, part: 'app', text: 'It is a shop.'};

  it('are listed oldest first', () => {
    // Arrange
    engine.proposeForMap(EXPLANATION);
    engine.proposeForMap(APP);

    // Act
    const listed = engine.mapProposals();

    // Assert
    expect(listed.map(one => one.subject)).toEqual([
      'explanation of module:src',
      'explanation of app',
    ]);
  });

  it('are none where nothing was proposed', () => {
    // Arrange
    const asked = engine;

    // Act
    const waiting = asked.mapProposalsWaiting();

    // Assert
    expect(waiting).toBe(0);
  });

  it('are counted without those a person has answered', () => {
    // Arrange
    engine.proposeForMap(EXPLANATION);
    engine.proposeForMap({
      kind: 'walkthrough',
      steps: [{part: 'app', text: 'It runs.'}],
    });
    engine.approveDecision(engine.proposeForMap(APP).id);

    // Act
    const waiting = engine.mapProposalsWaiting();

    // Assert
    expect(waiting).toBe(2);
  });

  it('are counted though an approved record is damaged', () => {
    // Arrange
    engine.approveDecision(engine.proposeForMap(APP).id);
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db
      .update(events)
      .set({actor: 'someone-else'})
      .where(eq(events.kind, 'decision.recorded'))
      .run();
    engine.proposeForMap(EXPLANATION);

    // Act
    const waiting = engine.mapProposalsWaiting();

    // Assert
    expect(waiting).toBe(1);
  });
});

describe('an approval that leads to the text of another', () => {
  it('is not shown: the map refuses, naming the record as damaged', () => {
    // Arrange
    const {id} = engine.proposeForMap(EXPLANATION);
    engine.approveDecision(id);
    const other = engine.proposeForMap({...EXPLANATION, part: 'app'});
    const row = store.db
      .select({seq: decisions.eventSeq})
      .from(decisions)
      .where(eq(decisions.id, other.id))
      .get();
    store.db
      .update(decisions)
      .set({eventSeq: row?.seq})
      .where(eq(decisions.id, id))
      .run();

    // Act
    const error = thrownBy(() => engine.architectureOf('app'));

    // Assert
    expect(isLilCaddieError(error, 'E_INVARIANT')).toBe(true);
    expect(String(error)).toContain(id);
  });
});

describe('an approved reading of a rule whose text may change', () => {
  const RULE = '- **R-1** Never cast. Parse it.\n';

  it.each([
    ['its first sentence changes', '- **R-1** Never guess. Parse it.\n', true],
    ['what follows changes', '- **R-1** Never cast. Read it.\n', true],
    [
      'another rule is written above it',
      `- **R-0** Ask first.\n${RULE}`,
      false,
    ],
  ])('once %s, is possibly out of date: %s', async (_, text, expected) => {
    // Arrange
    writeFixture(root, 'AGENTS.md', RULE);
    await engine.refreshCodeMap();
    const {id} = engine.proposeForMap({
      kind: 'reading',
      rule: 'R-1',
      verdict: 'met',
      text: 'I found no cast.',
      file: 'src/orders.ts',
    });
    engine.approveDecision(id);
    writeFixture(root, 'AGENTS.md', text);

    // Act
    const answer = shown();

    // Assert
    expect(answer.rules.find(rule => rule.id === 'R-1')).toMatchObject({
      judgedBy: 'agent',
      outdated: expected,
    });
  });
});

describe('the texts on one feature', () => {
  const FEATURE = {
    kind: 'feature',
    name: 'Take orders',
    text: 'A customer orders.',
    files: ['src/orders.ts'],
  } as const;

  it('give way to the newest, though its own text and an explanation are two subjects', () => {
    // Arrange
    engine.approveDecision(engine.proposeForMap(FEATURE).id);
    const later = engine.proposeForMap({
      kind: 'explanation',
      part: 'feature:take-orders',
      text: 'It also ships.',
    });

    // Act
    engine.approveDecision(later.id);

    // Assert
    expect(shown('feature:take-orders').explanation?.text).toBe(
      'It also ships.'
    );
  });

  it('are on one subject, however an accent in its name is encoded', () => {
    // Arrange
    engine.proposeForMap({...FEATURE, name: 'Caf\u00e9'});

    // Act
    const error = thrownBy(() =>
      engine.proposeForMap({...FEATURE, name: 'Cafe\u0301'})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.mapProposals().map(one => one.subject)).toEqual([
      'feature caf\u00e9',
    ]);
  });

  it('list a file once, though it was named twice', () => {
    // Arrange
    const files = ['src/orders.ts', './src/orders.ts'];

    // Act
    engine.proposeForMap({...FEATURE, files});

    // Assert
    expect(engine.mapProposals().map(one => one.text)).toEqual([
      'Take orders: A customer orders.\nFiles:\n- src/orders.ts',
    ]);
  });
});

describe('the text of a rule', () => {
  const rule = (id: string, file: string, line: number | null): PackRule => ({
    id,
    title: `The title of ${id}.`,
    file,
    line,
    enforcedBy: [],
    partly: false,
    restates: [],
  });
  const project = (
    rules: readonly PackRule[],
    packRules: readonly PackRule[] = []
  ): ProjectRules => ({
    files: ['RULES.md'],
    lookedFor: [],
    unread: [],
    rules,
    packRules,
  });

  it('goes to the next rule of its own file, in whatever order the rules are given', () => {
    // Arrange
    writeFixture(root, 'RULES.md', 'one\ntwo\nthree\nfour\nfive\n');
    writeFixture(root, 'OTHER.md', 'first\nsecond\n');
    const texts = ruleTexts(
      root,
      project(
        [
          rule('R-1', 'RULES.md', 4),
          rule('R-1', 'RULES.md', 1),
          rule('R-2', 'OTHER.md', 2),
          rule('R-1', 'GONE.md', 1),
        ],
        [rule('R-3', 'RULES.md', 3), rule('R-1', 'library.json', null)]
      )
    );

    // Act
    const found = texts('R-1');

    // Assert
    expect(found).toEqual([
      'four\nfive',
      'one\ntwo',
      'The title of R-1.',
      'The title of R-1.',
    ]);
  });

  it('is found in no long time for an id that is written 8,000 times', () => {
    // Arrange
    const lines = Array.from({length: 8_000}, (_, index) => `Rule ${index}.`);
    writeFixture(root, 'RULES.md', lines.join('\n'));
    const texts = ruleTexts(
      root,
      project(lines.map((_, index) => rule('R-1', 'RULES.md', index + 1)))
    );
    const began = performance.now();

    // Act
    const found = texts('R-1');

    // Assert
    expect(performance.now() - began).toBeLessThan(500);
    expect(found).toEqual(lines);
  });
});
