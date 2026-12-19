import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  Engine,
  evaluateGates,
  execCommand,
  openStore,
  parseLoop,
  queryEvents,
  type GateContext,
  type GateRegistry,
  type GateResult,
  type Loop,
  type Store,
  type WaiverMatch,
} from '@lilcaddie/core';
import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

allowLongTests();

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/detector.mjs', import.meta.url)
);
const REPORT = 'reports/ui.sarif';
const UI_GATE = {
  id: 'ui',
  type: 'custom',
  name: 'detector',
  options: {command: 'node detect.mjs', report: REPORT},
};

/** Stands in for a detector: writes the report it was given and exits 2, as one that found something does. */
const DETECT = `import * as fs from 'node:fs';

fs.mkdirSync('reports', {recursive: true});
fs.copyFileSync('source.sarif', '${REPORT}');
process.exit(2);
`;

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-detector-engine-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
  writeFixture(root, 'detect.mjs', DETECT);
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function detectorFinds(count: number, more: object = {}): void {
  const results = Array.from({length: count}, (_, index) => ({
    ruleId: 'side-tab',
    message: {text: `side tab ${index}`},
    locations: [
      {
        physicalLocation: {
          artifactLocation: {uri: `src/f${index}.css`},
          region: {startLine: 3},
        },
      },
    ],
  }));
  writeFixture(
    root,
    'source.sarif',
    JSON.stringify({
      version: '2.1.0',
      runs: [{tool: {driver: {name: 'ui-detector'}}, results, ...more}],
    })
  );
}

async function registry(): Promise<GateRegistry> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('detector.mjs has no default export to run.');
  }
  return {
    detector: (context, entry) =>
      (gate as (context: unknown, gate: unknown) => unknown)(context, entry),
  };
}

function loop(): Loop {
  return parseLoop(
    {name: 'work', phases: [{id: 'check', gates: [UI_GATE]}]},
    'test'
  );
}

async function judge(
  waivers: readonly WaiverMatch[] | undefined
): Promise<GateResult> {
  const phase = loop().phases[0];
  if (phase === undefined) throw new Error('no phase');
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
  const [result] = await evaluateGates(context, phase.gates, await registry());
  if (result === undefined) throw new Error('no result');
  return result;
}

const EVERYWHERE: WaiverMatch = {
  id: 'v_all',
  gate: 'ui',
  scope: 'everywhere',
  rule: null,
  file: null,
  text: null,
  path: null,
};

describe('the detector gate judged by the engine', () => {
  it('fails on its findings when no waiver is in force', async () => {
    // Arrange
    detectorFinds(3);

    // Act
    const result = await judge(undefined);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evaluated).toBe(true);
    expect(result.message).toContain('src/f0.css:3: [side-tab] side tab 0');
  });

  it('sets aside the one finding a waiver covers and names the two that are left', async () => {
    // Arrange
    detectorFinds(3);
    const one: WaiverMatch = {
      id: 'v_one',
      gate: 'ui',
      scope: 'finding',
      rule: 'side-tab',
      file: 'src/f1.css',
      text: 'side tab 1',
      path: null,
    };

    // Act
    const result = await judge([one]);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(
      'Set aside by waiver(s) v_one: 1 finding(s). Not waived: 2 finding(s)'
    );
  });

  it('passes when every finding is covered by a waiver in force', async () => {
    // Arrange
    detectorFinds(3);

    // Act
    const result = await judge([EVERYWHERE]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: 'Passes: 3 finding(s) set aside by waiver(s) v_all.',
    });
  });

  it('passes with exactly 2,000 findings, all covered', async () => {
    // Arrange
    detectorFinds(2000);

    // Act
    const result = await judge([EVERYWHERE]);

    // Assert
    expect(result.pass).toBe(true);
  });

  it('fails with 2,001 findings whatever waiver is in force', async () => {
    // Arrange
    detectorFinds(2001);

    // Act
    const result = await judge([EVERYWHERE]);

    // Assert
    expect(result.pass).toBe(false);
  });

  it('stays not judged, whatever waiver is in force, when the detector could not scan', async () => {
    // Arrange
    detectorFinds(3, {invocations: [{executionSuccessful: false}]});

    // Act
    const result = await judge([EVERYWHERE]);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evaluated).toBe(false);
  });

  it('sets aside a finding whose rule, file and message were each cut to the engine’s limit', async () => {
    // Arrange
    const long = 'x'.repeat(600);
    writeFixture(
      root,
      'source.sarif',
      JSON.stringify({
        version: '2.1.0',
        runs: [
          {
            tool: {driver: {name: 'ui-detector'}},
            results: [
              {
                ruleId: long,
                message: {text: long},
                locations: [
                  {physicalLocation: {artifactLocation: {uri: `src/${long}`}}},
                ],
              },
            ],
          },
        ],
      })
    );

    // Act
    const result = await judge([EVERYWHERE]);

    // Assert: a finding longer than the engine takes would be dropped, and the gate would fail.
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: 'Passes: 1 finding(s) set aside by waiver(s) v_all.',
    });
  });

  it('refuses an agent’s waiver of one of its findings, and records nothing', async () => {
    // Arrange
    const work = loop();
    const engine = new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[work.name, work]]),
      gates: await registry(),
      actor: 'mcp:claude',
    });
    engine.startRun('work', {goal: 'Check the interface'});
    let code: string | undefined;

    // Act
    try {
      engine.recordWaiver({
        gate: 'ui',
        scope: 'file',
        file: 'src/f1.css',
        reason: 'The side tab is the design the owner chose.',
      });
    } catch (error) {
      code = isLilCaddieError(error) ? error.code : String(error);
    }

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(
      queryEvents(store.db, {kind: 'waiver.recorded', limit: 10}).events.length
    ).toBe(0);
  });
});
