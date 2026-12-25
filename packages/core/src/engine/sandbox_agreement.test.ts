import {spawn, type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {withCommandRunner} from '../loop/remote_exec.js';
import {openProject, type OpenProject} from '../project/project.js';
import {recordTrust} from '../project/trust.js';

allowLongTests();

// The sandbox waits for some of the runner's answers without giving way, so the runner has to be another process.
// It is the built one: packages/core/dist.
const BUILT = new URL('../../dist/index.js', import.meta.url).href;
const RUNNER = `
const [built, root, requireTrust] = process.argv.slice(1);
const {startCommandRunner} = await import(built);
const runner = await startCommandRunner(root, {requireTrust: requireTrust === 'true'});
console.log(runner.localAddress);
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
`;

const LOOP = '.lilcaddie/loops/work.json';
const CONFIG = '.lilcaddie/config.json';
const APPROVERS = '.lilcaddie/approvers.json';

/** A loop with nothing to run: only a file has to be there. */
const FILE_LOOP = {
  name: 'work',
  phases: [{id: 'do', gates: [{type: 'file', path: 'README.md'}]}],
};
const COMMAND_LOOP = {
  name: 'work',
  phases: [
    {id: 'do', gates: [{type: 'command', run: writeToFile('RAN', 'yes')}]},
  ],
};

let base: string;
let root: string;
let home: string;
const sessions: OpenProject[] = [];
const children: ChildProcess[] = [];

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-sandbox-agreed-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, 'README.md', 'An app.\n');
  writeFixture(root, LOOP, FILE_LOOP);
  writeFixture(root, CONFIG, {policy: {retry: 3}});
  writeFixture(root, APPROVERS, {approvers: []});
});

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  const ended = once(child, 'exit');
  child.stdin?.end();
  await ended;
}

afterEach(async () => {
  for (const session of sessions.splice(0)) session.close();
  for (const child of children.splice(0)) await stop(child);
  clearLilCaddieEnv();
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function runnerFor(
  directory: string,
  requireTrust = true
): Promise<{readonly address: string; readonly child: ChildProcess}> {
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      RUNNER,
      BUILT,
      directory,
      String(requireTrust),
    ],
    {stdio: ['pipe', 'pipe', 'inherit']}
  );
  children.push(child);
  const said: unknown[] = await once(child.stdout, 'data');
  return {address: String(said[0]).trim(), child};
}

/** Opens `directory` as lilcaddie does inside the sandbox. */
function inSandboxAt(directory: string): OpenProject {
  standInSandbox();
  const session = openProject(directory, {
    actor: 'mcp:test',
    requireTrust: false,
  });
  sessions.push(session);
  return session;
}

interface Outcome {
  readonly outcome: string | null;
  readonly refused: string | null;
  readonly recorded: number;
  readonly status: string;
  readonly iteration: number;
}

/** Starts a run and advances it once; says how that ended and how many events the advance recorded. */
async function advanceOnce(
  session: OpenProject,
  address?: string
): Promise<Outcome> {
  return withCommandRunner(address, async () => {
    const {engine} = session;
    const run = engine.startRun('work', {goal: 'Try it.'});
    const before = engine.ledgerHead();
    let outcome: string | null = null;
    let refused: string | null = null;
    try {
      outcome = (await engine.advance()).outcome;
    } catch (error) {
      refused = isLilCaddieError(error) ? error.code : String(error);
    }
    const {status, iteration} = engine.getRun(run.id);
    return {
      outcome,
      refused,
      recorded: engine.ledgerHead() - before,
      status,
      iteration,
    };
  });
}

const REFUSED: Outcome = {
  outcome: null,
  refused: 'E_UNTRUSTED',
  recorded: 0,
  status: 'active',
  iteration: 0,
};

describe('a run in the sandbox, whose commands another machine runs', () => {
  it.each([
    ['its loop', LOOP, {...FILE_LOOP, description: 'Changed'}],
    ['config.json', CONFIG, {policy: {retry: 9}}],
    [
      'approvers.json',
      APPROVERS,
      {$schema: 'https://example.invalid/x', approvers: []},
    ],
  ])(
    'is refused, with nothing recorded, where %s changed after the agreement, though it runs no command',
    async (_what, file, changed) => {
      // Arrange
      recordTrust(root);
      writeFixture(root, file, changed);
      const {address} = await runnerFor(root);
      const session = inSandboxAt(root);

      // Act
      const outcome = await advanceOnce(session, address);

      // Assert
      expect(outcome).toEqual(REFUSED);
    }
  );

  it('is refused where the loop was changed, loaded, and put back', async () => {
    // Arrange
    recordTrust(root);
    const {address} = await runnerFor(root);
    writeFixture(root, LOOP, {...FILE_LOOP, description: 'Changed'});
    const session = inSandboxAt(root);
    writeFixture(root, LOOP, FILE_LOOP);

    // Act
    const outcome = await advanceOnce(session, address);

    // Assert
    expect(outcome).toEqual(REFUSED);
  });

  it('is refused, and its command not run, where the sandbox loaded another loop than the runner has', async () => {
    // Arrange
    writeFixture(root, LOOP, COMMAND_LOOP);
    recordTrust(root);
    const {address} = await runnerFor(root);
    const inside = path.join(base, 'inside');
    fs.cpSync(root, inside, {recursive: true});
    writeFixture(inside, LOOP, {...COMMAND_LOOP, description: 'Changed'});
    const session = inSandboxAt(inside);

    // Act
    const outcome = await advanceOnce(session, address);

    // Assert
    expect(outcome).toEqual(REFUSED);
    expect(fs.existsSync(path.join(root, 'RAN'))).toBe(false);
  });

  it('is refused where the runner gives no answer', async () => {
    // Arrange
    recordTrust(root);
    const {address, child} = await runnerFor(root);
    await stop(child);
    const session = inSandboxAt(root);

    // Act
    const outcome = await advanceOnce(session, address);

    // Assert
    expect(outcome).toEqual(REFUSED);
  });

  it('goes on, its command run by the runner, where what it loaded was agreed to', async () => {
    // Arrange
    writeFixture(root, LOOP, COMMAND_LOOP);
    recordTrust(root);
    const {address} = await runnerFor(root);
    const inside = path.join(base, 'inside');
    fs.cpSync(root, inside, {recursive: true});
    const session = inSandboxAt(inside);

    // Act
    const outcome = await advanceOnce(session, address);

    // Assert
    expect(outcome).toMatchObject({outcome: 'completed', refused: null});
    expect(fs.existsSync(path.join(root, 'RAN'))).toBe(true);
    expect(fs.existsSync(path.join(inside, 'RAN'))).toBe(false);
  });

  describe('that observes a command', () => {
    const COMMAND = writeToFile('RAN', 'yes');
    const OBSERVED_LOOP = {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [
            {
              type: 'evidence',
              kind: 'test-run',
              observed: true,
              commands: [COMMAND],
            },
          ],
        },
      ],
    };

    /** Observes the command in a copy of the repository, as the sandbox holds one; its exit code, or the refusal. */
    async function observedInside(
      address: string
    ): Promise<{readonly seen: unknown; readonly recorded: number}> {
      const inside = path.join(base, 'inside');
      const {engine} = inSandboxAt(inside);
      return withCommandRunner(address, async () => {
        engine.startRun('work', {goal: 'Try it.'});
        const before = engine.ledgerHead();
        const seen = await engine
          .observe({kind: 'test-run', command: COMMAND})
          .then(
            ({exitCode}) => exitCode,
            (error: unknown) =>
              isLilCaddieError(error) ? error.code : String(error)
          );
        return {seen, recorded: engine.ledgerHead() - before};
      });
    }

    beforeEach(() => {
      writeFixture(root, LOOP, OBSERVED_LOOP);
      recordTrust(root);
      fs.cpSync(root, path.join(base, 'inside'), {recursive: true});
    });

    it('records what it exited with, where what it loaded was agreed to', async () => {
      // Arrange
      const {address} = await runnerFor(root);

      // Act
      const outcome = await observedInside(address);

      // Assert
      expect(outcome).toEqual({seen: 0, recorded: 1});
      expect(fs.existsSync(path.join(root, 'RAN'))).toBe(true);
    });

    it('is refused, with nothing run or recorded, where the loop it loaded was not agreed to', async () => {
      // Arrange
      const {address} = await runnerFor(root);
      writeFixture(path.join(base, 'inside'), LOOP, {
        ...OBSERVED_LOOP,
        description: 'Changed',
      });

      // Act
      const outcome = await observedInside(address);

      // Assert
      expect(outcome).toEqual({seen: 'E_UNTRUSTED', recorded: 0});
      expect(fs.existsSync(path.join(root, 'RAN'))).toBe(false);
    });
  });

  it('goes on where the runner waits for no agreement', async () => {
    // Arrange
    const {address} = await runnerFor(root, false);
    const session = inSandboxAt(root);

    // Act
    const outcome = await advanceOnce(session, address);

    // Assert
    expect(outcome).toMatchObject({outcome: 'completed', refused: null});
  });

  it('asks nobody where no runner is set', async () => {
    // Arrange
    const session = inSandboxAt(root);

    // Act
    const outcome = await advanceOnce(session);

    // Assert
    expect(outcome).toMatchObject({outcome: 'completed', refused: null});
  });
});
