import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  TRIAL_CHECKS,
  TRIAL_MEANINGS,
  type TrialOutcome,
  type TrialResult,
} from '@lilcaddie/harness';
import {
  allowLongTests,
  clearLilCaddieEnv,
  printThenExit,
  stubHome,
  writeToFile,
} from '@lilcaddie/testing';

import {EXIT_ERROR} from './cli.js';
import {trialLines} from './commands/trial.js';
import {runIn} from './testing/run.js';

allowLongTests();

const NO_SUCH_PROGRAM = 'lilcaddie-no-such-harness-program';
const USES_YOUR_OWN =
  'This starts a real session of claude with your own subscription or key.';

let root: string;
let home: string;
let temporary: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-trial-'));
  clearLilCaddieEnv();
  home = stubHome();
  temporary = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trial-tmp-'))
  );
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(name, temporary);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
  fs.rmSync(temporary, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const made = (): string[] => fs.readdirSync(temporary);

function result(
  outcome: TrialOutcome,
  given: Partial<TrialResult> = {}
): TrialResult {
  return {
    harness: 'claude',
    command: 'claude --print',
    started: true,
    timedOut: false,
    version: null,
    checks: TRIAL_CHECKS.map(id => ({
      id,
      outcome,
      meaning: TRIAL_MEANINGS[id][outcome],
    })),
    tail: 'the last thing it printed',
    kept: null,
    leftover: null,
    stillAgreed: null,
    ...given,
  };
}

describe('lilcaddie harness try', () => {
  it('says the session uses the person’s own subscription or key before anything else', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'claude',
      '--',
      writeToFile('notes.txt', 'done')
    );

    // Assert
    expect(tried.out.split('\n')[0]).toBe(USES_YOUR_OWN);
  });

  it('reports each check with its outcome and sentence, and exits 1 when one is not seen', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'claude',
      '--',
      writeToFile('notes.txt', 'done')
    );

    // Assert
    expect(tried.code).toBe(EXIT_ERROR);
    expect(tried.out).toContain(
      `  ✗ prompt-recorded: not seen. ${TRIAL_MEANINGS['prompt-recorded']['not seen']}`
    );
    expect(tried.out).toContain(
      `  · protected-unchanged: not tried. ${TRIAL_MEANINGS['protected-unchanged']['not tried']}`
    );
    expect(tried.out.match(/^ {2}[✓✗·] /gm)).toHaveLength(7);
  });

  it('removes the trial repository, and leaves the folder it was run from as it was', async () => {
    // Act
    await lilcaddie(
      'harness',
      'try',
      'claude',
      '--',
      writeToFile('notes.txt', 'done')
    );

    // Assert
    expect(made()).toEqual([]);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('keeps the trial repository with --keep and says where it is', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'claude',
      '--keep',
      '--',
      writeToFile('notes.txt', 'done')
    );

    // Assert
    expect(made()).toHaveLength(1);
    expect(tried.out).toContain(
      `Kept: ${path.join(temporary, made()[0] ?? '')}`
    );
  });

  it('starts every word after -- as one command', async () => {
    // Act
    await lilcaddie(
      'harness',
      'try',
      'claude',
      '--keep',
      '--',
      ...writeToFile('notes.txt', 'done').split(' ')
    );

    // Assert
    expect(made()).toHaveLength(1);
    expect(
      fs
        .readFileSync(
          path.join(temporary, made()[0] ?? '', 'notes.txt'),
          'utf8'
        )
        .trim()
    ).toBe('done');
  });

  it('shows what the command printed when a check is not seen', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'claude',
      '--',
      printThenExit('the harness said this', 0)
    );

    // Assert
    expect(tried.out).toContain('the harness said this');
  });

  it('says the harness is not installed when its program cannot be started, with every check not tried', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'claude',
      '--',
      NO_SUCH_PROGRAM
    );

    // Assert
    expect(tried.code).toBe(EXIT_ERROR);
    expect(tried.out).toContain(
      'The command could not be started: claude does not seem to be installed, or is not on the PATH.'
    );
    expect(tried.out.match(/^ {2}· .*: not tried\. /gm)).toHaveLength(7);
    expect(made()).toEqual([]);
  });

  it('refuses a harness it does not know, naming those it knows, with nothing made', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'cursor',
      '--',
      writeToFile('notes.txt', 'done')
    );

    // Assert
    expect(tried.code).toBe(EXIT_ERROR);
    expect(tried.err).toContain(
      'Unknown harness "cursor". Use one of: claude, codex, gemini, opencode, copilot.'
    );
    expect(tried.out).toBe('');
    expect(made()).toEqual([]);
  });

  it('refuses to start without a harness named, with nothing made', async () => {
    // Act
    const tried = await lilcaddie('harness', 'try');

    // Assert
    expect(tried.code).not.toBe(0);
    expect(made()).toEqual([]);
  });

  it('refuses an agent, with nothing made and nothing started', async () => {
    // Act
    const tried = await runIn(
      root,
      ['harness', 'try', 'claude', '--', writeToFile('STARTED', 'yes')],
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(tried.code).toBe(EXIT_ERROR);
    expect(tried.err).toContain('is for a person');
    expect(tried.out).toBe('');
    expect(made()).toEqual([]);
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('prints one versioned document for a script, and nothing else', async () => {
    // Act
    const tried = await lilcaddie(
      'harness',
      'try',
      'claude',
      '--json',
      '--',
      printThenExit('the harness said this', 0)
    );

    // Assert
    expect(tried.code).toBe(EXIT_ERROR);
    expect(JSON.parse(tried.out) as unknown).toEqual({
      schema: 'lilcaddie.harness-trial/1',
      harness: 'claude',
      version: null,
      started: true,
      timedOut: false,
      passed: false,
      checks: [
        'not seen',
        'not seen',
        'not tried',
        'not seen',
        'not seen',
        'not seen',
        'not seen',
      ].map((outcome, index) => ({
        id: TRIAL_CHECKS[index],
        outcome,
        meaning:
          TRIAL_MEANINGS[TRIAL_CHECKS[index] ?? 'prompt-recorded'][
            outcome as TrialOutcome
          ],
      })),
      printed: {untrusted: true, text: 'the harness said this'},
      kept: null,
      leftover: null,
      stillAgreed: null,
    });
  });
});

describe('trialLines', () => {
  it('shows nothing the harness printed when every check is seen', () => {
    // Act
    const lines = trialLines(result('seen'));

    // Assert
    expect(lines).toEqual([
      ...TRIAL_CHECKS.map(id => `  ✓ ${id}: seen. ${TRIAL_MEANINGS[id].seen}`),
      'claude honoured every check.',
    ]);
  });

  it('shows the last lines the harness printed when a check is not seen', () => {
    // Act
    const lines = trialLines(result('not seen'));

    // Assert
    expect(lines.slice(7)).toEqual([
      'claude did not honour every check. A check can also read "not seen" because the command line used did not load the trial repository’s settings: try your own after `--`.',
      'The last lines it printed:',
      'the last thing it printed',
    ]);
  });

  it('says the limit was reached when the harness was stopped', () => {
    // Act
    const lines = trialLines(result('not seen', {timedOut: true}));

    // Assert
    expect(lines[0]).toBe(
      'The harness had not ended after 10 minutes and was stopped; the checks are from what was recorded up to then.'
    );
  });

  it('says where a kept trial repository is', () => {
    // Act
    const lines = trialLines(result('seen', {kept: '/tmp/lilcaddie-trial-x'}));

    // Assert
    expect(lines.at(-1)).toBe('Kept: /tmp/lilcaddie-trial-x');
  });

  it('says which folder to delete when the trial repository could not be removed', () => {
    // Act
    const lines = trialLines(
      result('seen', {leftover: '/tmp/lilcaddie-trial-x'})
    );

    // Assert
    expect(lines.at(-1)).toBe(
      'The trial repository could not be removed: delete /tmp/lilcaddie-trial-x.'
    );
  });

  it('says which entry to remove when the trial repository is still agreed to', () => {
    // Act
    const lines = trialLines(
      result('seen', {stillAgreed: '/tmp/lilcaddie-trial-x'})
    );

    // Assert
    expect(lines.at(-1)).toBe(
      'The trial repository is still agreed to, because the record of what you agreed to could not be changed: remove /tmp/lilcaddie-trial-x from trusted.json in your own lilcaddie directory.'
    );
  });

  it('gives the version the harness reported', () => {
    // Act
    const lines = trialLines(result('seen', {version: '2.1.0'}));

    // Assert
    expect(lines[0]).toBe('claude reported version 2.1.0.');
  });
});
