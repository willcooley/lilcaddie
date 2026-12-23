import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {writeFixture} from '@lilcaddie/testing';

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
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gates-waivers-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
};

function phaseOf(...gates: ReadonlyArray<Record<string, unknown>>): Phase {
  return parseLoop({name: 'test', phases: [{id: 'work', gates}]}, 'test')
    .phases[0]!;
}

function contextFor(
  phase: Phase,
  waivers: readonly WaiverMatch[] | undefined
): GateContext {
  return {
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
}

async function judge(
  waivers: readonly WaiverMatch[] | undefined,
  gate: Record<string, unknown> = NO_TODO,
  registry: GateRegistry = {}
): Promise<GateResult> {
  const phase = phaseOf(gate);
  const [result] = await evaluateGates(
    contextFor(phase, waivers),
    phase.gates,
    registry
  );
  if (result === undefined) throw new Error('no result');
  return result;
}

function fileWaiver(id: string, file: string): WaiverMatch {
  return {
    id,
    gate: 'no-todo',
    scope: 'file',
    rule: null,
    file,
    text: null,
    path: null,
  };
}

describe('a gate judged with waivers in force', () => {
  it('passes when every finding is covered, saying how many were set aside and by which waivers', async () => {
    // Arrange
    write('src/a.ts', '// TODO a\n');
    write('src/b.ts', '// TODO b\n');

    // Act
    const result = await judge([
      fileWaiver('w_a', 'src/a.ts'),
      fileWaiver('w_b', 'src/b.ts'),
    ]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: 'Passes: 2 finding(s) set aside by waiver(s) w_a, w_b.',
    });
  });

  it('keeps each finding set aside, with its waiver, in the result’s evidence', async () => {
    // Arrange
    write('src/a.ts', 'const a = 1;\n// TODO a\n');

    // Act
    const result = await judge([fileWaiver('w_a', 'src/a.ts')]);

    // Assert
    expect(result.evidence['waived']).toEqual([
      {
        rule: 'TODO',
        file: 'src/a.ts',
        line: 2,
        text: '// TODO a',
        waiver: 'w_a',
      },
    ]);
  });

  it('fails on a finding no waiver covers, naming it apart from the ones set aside', async () => {
    // Arrange
    write('src/a.ts', '// TODO a\n');
    write('src/b.ts', '// TODO b\n');

    // Act
    const result = await judge([fileWaiver('w_a', 'src/a.ts')]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message:
        'Remove these matches of /TODO/:\nsrc/a.ts:1: // TODO a\nsrc/b.ts:1: // TODO b\n' +
        'Set aside by waiver(s) w_a: 1 finding(s). Not waived: 1 finding(s):\nsrc/b.ts:1: // TODO b',
    });
  });

  it('fails as before when there is no waiver', async () => {
    // Arrange
    write('src/a.ts', '// TODO a\n');

    // Act
    const result = await judge([]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message: 'Remove these matches of /TODO/:\nsrc/a.ts:1: // TODO a',
    });
  });

  it('fails as before when no waivers are given at all', async () => {
    // Arrange
    write('src/a.ts', '// TODO a\n');

    // Act
    const result = await judge(undefined);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message: 'Remove these matches of /TODO/:\nsrc/a.ts:1: // TODO a',
    });
  });

  it('passes with exactly 2,000 findings, all covered', async () => {
    // Arrange
    write('src/many.ts', '// TODO\n'.repeat(2000));

    // Act
    const result = await judge([fileWaiver('w_many', 'src/many.ts')]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: 'Passes: 2000 finding(s) set aside by waiver(s) w_many.',
    });
  });

  it('sets nothing aside past 2,000 findings, because not every finding was seen', async () => {
    // Arrange
    write('src/many.ts', '// TODO\n'.repeat(2001));

    // Act
    const result = await judge([fileWaiver('w_many', 'src/many.ts')]);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evidence['waived']).toBe(undefined);
  });

  it('sets aside the findings a custom gate returns', async () => {
    // Arrange
    const registry: GateRegistry = {
      scanner: () => ({
        pass: false,
        message: '1 finding',
        findings: [
          {rule: 'xss', file: 'src/a.ts', line: 3, text: 'x.innerHTML = y'},
        ],
      }),
    };
    const waiver: WaiverMatch = {
      id: 'w_scan',
      gate: 'scan',
      scope: 'finding',
      rule: 'xss',
      file: 'src/a.ts',
      text: 'x.innerHTML = y',
      path: null,
    };

    // Act
    const result = await judge(
      [waiver],
      {id: 'scan', type: 'custom', name: 'scanner'},
      registry
    );

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: 'Passes: 1 finding(s) set aside by waiver(s) w_scan.',
    });
  });

  it('sets nothing aside where a custom gate says its list of findings was cut', async () => {
    // Arrange
    const registry: GateRegistry = {
      scanner: () => ({
        pass: false,
        message: 'More findings than are listed.',
        findings: [
          {rule: 'xss', file: 'src/a.ts', line: 3, text: 'x.innerHTML = y'},
        ],
        findingsCut: true,
      }),
    };
    const waiver: WaiverMatch = {
      id: 'w_scan',
      gate: 'scan',
      scope: 'finding',
      rule: 'xss',
      file: 'src/a.ts',
      text: 'x.innerHTML = y',
      path: null,
    };

    // Act
    const result = await judge(
      [waiver],
      {id: 'scan', type: 'custom', name: 'scanner'},
      registry
    );

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message: 'More findings than are listed.',
    });
  });

  it('keeps a custom gate’s own verdict when its list of findings is malformed', async () => {
    // Arrange
    const registry: GateRegistry = {
      scanner: () => ({
        pass: false,
        message: '1 finding',
        findings: [{file: 7}],
      }),
    };
    const waiver: WaiverMatch = {
      id: 'w_all',
      gate: 'scan',
      scope: 'everywhere',
      rule: null,
      file: null,
      text: null,
      path: null,
    };

    // Act
    const result = await judge(
      [waiver],
      {id: 'scan', type: 'custom', name: 'scanner'},
      registry
    );

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message: '1 finding',
    });
  });
});
