import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {parseLoop, type Phase} from './definition.js';
import {
  evaluateGates,
  execCommand,
  type GateContext,
  type GateRegistry,
  type GateResult,
} from './gates.js';
import {type WaiverMatch} from './waivers.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gates-kept-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const READER = {id: 'reader', type: 'custom', name: 'reader'};

const KEPT = {
  verdict: 'changes',
  approved: false,
  findings: [{id: 'R-1', severity: 'Important', problem: 'No test.'}],
  answers: [{id: 'R-7', status: 'open'}],
};

const EVERYWHERE: WaiverMatch = {
  id: 'w_all',
  gate: 'reader',
  scope: 'everywhere',
  rule: null,
  file: null,
  text: null,
  path: null,
};

function phaseOf(gate: Record<string, unknown>): Phase {
  const phase = parseLoop(
    {name: 'test', phases: [{id: 'work', gates: [gate]}]},
    'test'
  ).phases[0];
  if (phase === undefined) throw new Error('no phase');
  return phase;
}

async function judge(
  returned: unknown,
  waivers?: readonly WaiverMatch[]
): Promise<GateResult> {
  const phase = phaseOf(READER);
  const context: GateContext = {
    root,
    phase,
    exec: (command, options) => execCommand(root, command, options),
    evidence: () => [],
    outputs: () => ({}),
    approvals: () => [],
    approvalProblems: () => [],
    artifact: () => null,
    phaseSnapshot: () => ({}),
    fingerprint: () => null,
    changes: () => null,
    runChanges: () => null,
    memories: () => [],
    instructions: () => null,
    wrote: () => undefined,
    ...(waivers === undefined ? {} : {waivers}),
  };
  const registry: GateRegistry = {reader: () => returned};
  const [result] = await evaluateGates(context, phase.gates, registry);
  if (result === undefined) throw new Error('no result');
  return result;
}

describe('the review a custom gate hands back', () => {
  it('is carried on the result of a gate that passes', async () => {
    // Arrange, Act
    const result = await judge({pass: true, message: 'Read.', review: KEPT});

    // Assert
    expect(result.pass).toBe(true);
    expect(result.review).toEqual(KEPT);
  });

  it('is carried on the result of a gate that fails', async () => {
    // Arrange, Act
    const result = await judge({pass: false, message: 'Read.', review: KEPT});

    // Assert
    expect(result.pass).toBe(false);
    expect(result.review).toEqual(KEPT);
  });

  it('is absent from the result of a gate that hands none back', async () => {
    // Arrange, Act
    const result = await judge({pass: true, message: 'Read.'});

    // Assert
    expect('review' in result).toBe(false);
  });

  it('is left out when it does not fit, and the verdict and message of the gate stand', async () => {
    // Arrange, Act
    const result = await judge({
      pass: false,
      message: 'Read.',
      review: {...KEPT, findings: [{id: 'R-1', severity: 'Blocker'}]},
    });

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toBe('Read.');
    expect('review' in result).toBe(false);
  });

  it('is still carried when a waiver sets every finding of the gate aside', async () => {
    // Arrange
    const returned = {
      pass: false,
      message: 'One marker.',
      findings: [{rule: 'marker', file: 'src/a.ts', text: '// marker'}],
      review: KEPT,
    };

    // Act
    const result = await judge(returned, [EVERYWHERE]);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.message).toContain('set aside by waiver(s) w_all');
    expect(result.review).toEqual(KEPT);
  });

  it('is still carried when a waiver sets only some findings aside', async () => {
    // Arrange
    const returned = {
      pass: false,
      message: 'Two markers.',
      findings: [
        {rule: 'marker', file: 'src/a.ts', text: '// marker'},
        {rule: 'marker', file: 'src/b.ts', text: '// marker'},
      ],
      review: KEPT,
    };
    const one: WaiverMatch = {...EVERYWHERE, scope: 'file', file: 'src/a.ts'};

    // Act
    const result = await judge(returned, [one]);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.review).toEqual(KEPT);
  });
});
