import {eq} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, parseId, type ErrorCode} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {queryEvents, verifyChain} from '../store/ledger.js';
import {decisions} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-retirement-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const engineAs = (actor: string): Engine =>
  new Engine({store, root, loops: new Map(), actor});

function thrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('a request to retire a memory', () => {
  it('is filed by an agent, and changes nothing until a person approves it', () => {
    const agent = engineAs('mcp:claude');
    const written = agent.writeMemory({
      content: 'Do not edit the migrations.',
      kind: 'warning',
    });
    const id = parseId('memory', written.id);
    vi.stubEnv('CLAUDECODE', '1');

    const asked = agent.requestRetirement(id, 'The migrations were removed.');

    expect(agent.recall().map(memory => memory.id)).toEqual([id]);
    expect(agent.retirementRequests()).toMatchObject([
      {id: asked.id, reason: 'The migrations were removed.'},
    ]);
    expect(agent.retirementRequests()[0]?.question).toContain(
      `Retire this warning (repo), so that no later session is shown it? ${id}: Do not edit the migrations.`
    );
    expect(
      isLilCaddieError(
        thrownBy(() => {
          agent.approveDecision(asked.id);
        }),
        'E_HUMAN_ONLY'
      )
    ).toBe(true);
    expect(agent.recall()).toHaveLength(1);
    expect(queryEvents(store.db, {kind: 'memory.retired'}).events).toEqual([]);
  });

  it('retires the memory, with the reason, when a person approves', () => {
    const engine = engineAs('test');
    const written = engine.writeMemory({
      content: 'Deploys go through Jenkins.',
    });
    const id = parseId('memory', written.id);
    const asked = engine.requestRetirement(id, 'Deploys moved.');

    engine.approveDecision(asked.id, {by: 'ada'});

    expect(engine.recall()).toEqual([]);
    expect(engine.listMemories({state: 'all'})).toMatchObject([
      {
        id,
        state: 'retired',
        retiredReason: `Asked for in ${asked.id}: Deploys moved.`,
      },
    ]);
    expect(engine.retirementRequests()).toEqual([]);
    expect(verifyChain(store.db)).toMatchObject({ok: true});
  });

  it('keeps the memory when a person rejects, and may be asked again', () => {
    const engine = engineAs('test');
    const written = engine.writeMemory({
      content: 'Deploys go through Jenkins.',
    });
    const id = parseId('memory', written.id);
    const asked = engine.requestRetirement(id, 'Deploys moved.');

    engine.rejectDecision(asked.id);

    expect(engine.recall()).toHaveLength(1);
    expect(engine.retirementRequests()).toEqual([]);
    expect(engine.requestRetirement(id, 'They really did.').id).not.toBe(
      asked.id
    );
  });

  it('retires the memory the ledger names, not one the row was changed to', () => {
    const engine = engineAs('test');
    const asked = parseId(
      'memory',
      engine.writeMemory({content: 'Deploys go through Jenkins.'}).id
    );
    const guard = parseId(
      'memory',
      engine.writeMemory({content: 'Never push to main.', kind: 'warning'}).id
    );
    const request = engine.requestRetirement(asked, 'Deploys moved.');
    store.write(tx =>
      tx
        .update(decisions)
        .set({rule: `retire:${guard}`, question: 'Retire a note?'})
        .where(eq(decisions.id, request.id))
        .run()
    );

    engine.approveDecision(request.id);

    expect(engine.recall().map(memory => memory.id)).toEqual([guard]);
  });

  it('refuses no reason, an unknown memory, one not recalled, and a second request', () => {
    const engine = engineAs('test');
    const written = engine.writeMemory({content: 'A lesson.'});
    const id = parseId('memory', written.id);
    const code = (act: () => unknown, expected: ErrorCode): boolean =>
      isLilCaddieError(thrownBy(act), expected);

    expect(
      code(() => engine.requestRetirement(id, '   '), 'E_INVALID_INPUT')
    ).toBe(true);
    expect(
      code(
        () =>
          engine.requestRetirement(
            parseId('memory', 'm_doesnotexist0000'),
            'Gone.'
          ),
        'E_NOT_FOUND'
      )
    ).toBe(true);
    engine.requestRetirement(id, 'It no longer holds.');
    expect(
      code(() => engine.requestRetirement(id, 'Again.'), 'E_INVALID_INPUT')
    ).toBe(true);
    engine.retireMemory(id, 'A person got there first.');
    expect(
      code(() => engine.requestRetirement(id, 'Once more.'), 'E_INVALID_INPUT')
    ).toBe(true);
  });

  it('takes a secret out of the reason before it is recorded', () => {
    const engine = engineAs('test');
    const written = engine.writeMemory({content: 'A lesson.'});
    const secret = `ghp_${'a1B2'.repeat(9)}`;

    engine.requestRetirement(
      parseId('memory', written.id),
      `The token ${secret} was rotated.`
    );

    const [event] = queryEvents(store.db, {kind: 'decision.recorded'}).events;
    expect(JSON.stringify(event?.payload)).not.toContain(secret);
  });
});
