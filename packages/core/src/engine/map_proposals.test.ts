import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy, writeFixture} from '@lilcaddie/testing';

import type {ArchitectureView} from '../architecture/view.js';
import {verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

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
