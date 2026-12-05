import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {execCommand} from '@lilcaddie/core';
import {allowLongTests, printFile, writeFixture} from '@lilcaddie/testing';

allowLongTests();

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/pr-ready.mjs', import.meta.url)
);
const VIEW =
  'gh pr view --json number,url,state,isDraft,mergeable,reviewDecision,headRefOid';
const CHECKS = 'gh pr checks --json name,bucket,link';
const URL_OF_7 = 'https://github.com/acme/web/pull/7';

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
  evidence: z.unknown().optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Said {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
}

const says = (output: string, code = 0): Said => ({
  code,
  timedOut: false,
  output,
});

const pullRequest = (fields: Readonly<Record<string, unknown>> = {}): Said =>
  says(
    JSON.stringify({
      number: 7,
      url: URL_OF_7,
      state: 'OPEN',
      isDraft: false,
      mergeable: 'MERGEABLE',
      reviewDecision: '',
      headRefOid: 'abc123',
      ...fields,
    })
  );

interface Check {
  readonly name: string;
  readonly bucket: string;
  readonly link: string;
}

const check = (name: string, bucket: string): Check => ({
  name,
  bucket,
  link: `https://ci.example/${name}`,
});

const checks = (...list: readonly Check[]): Said => says(JSON.stringify(list));

const GREEN = checks(check('build', 'pass'), check('lint', 'pass'));

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-pr-ready-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

async function loadGate(): Promise<
  (context: unknown, gate: unknown) => unknown
> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('pr-ready.mjs has no default export to run.');
  }
  return gate as (context: unknown, gate: unknown) => unknown;
}

async function judge(
  view: Said,
  checked: Said | readonly Said[] = GREEN,
  options: Readonly<Record<string, unknown>> = {}
): Promise<Outcome & {readonly ran: readonly string[]}> {
  const gate = await loadGate();
  const ran: string[] = [];
  const answers: Said[] = 'code' in checked ? [checked] : [...checked];
  const viewCommand =
    typeof options['view'] === 'object' && options['view'] !== null
      ? 'x view'
      : VIEW;
  const context = {
    root,
    exec: (command: string): Promise<Said> => {
      ran.push(command);
      if (command === viewCommand) return Promise.resolve(view);
      const next = answers.length > 1 ? answers.shift() : answers[0];
      return Promise.resolve(next ?? says('', 1));
    },
    outputs: () => ({}),
    memories: () => [],
  };
  const returned: unknown = await gate(context, {
    type: 'custom',
    name: 'pr-ready',
    id: 'pr-ready',
    options,
  });
  return {...outcomeSchema.parse(returned), ran};
}

describe('a pull request that is ready', () => {
  it('passes, naming its number and address, and asks only its two questions', async () => {
    // Arrange
    const view = pullRequest();

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain(`#7 (${URL_OF_7})`);
    expect(outcome.ran).toEqual([VIEW, CHECKS]);
  });

  it('records the pull request and how its checks came out', async () => {
    // Arrange
    const checked = checks(
      check('build', 'pass'),
      check('lint', 'pass'),
      check('docs', 'skipping')
    );

    // Act
    const outcome = await judge(pullRequest(), checked);

    // Assert
    expect(outcome.evidence).toEqual({
      pullRequest: {number: 7, url: URL_OF_7, head: 'abc123'},
      checks: {passed: 2, failed: 0, unfinished: 0, skipped: 1},
    });
  });

  it('passes when it is merged, saying so, without asking about its checks', async () => {
    // Arrange
    const view = pullRequest({state: 'MERGED'});

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('is merged');
    expect(outcome.ran).toEqual([VIEW]);
  });

  it('is read from among the other lines the tool prints', async () => {
    // Arrange
    const view = says(
      `hint: if you need to wait for this pull request, use this instead of polling:\n  - It prints the first event as a JSON line.\n${pullRequest().output}\n`
    );

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('passes with no checks at all, and fails saying none ran where the loop requires them', async () => {
    // Arrange
    const none = says("no checks reported on the 'feature' branch");

    // Act
    const lenient = await judge(pullRequest(), none);
    const strict = await judge(pullRequest(), none, {requireChecks: true});

    // Assert
    expect([lenient.pass, strict.pass]).toEqual([true, false]);
    expect(strict.message).toContain('no check ran');
  });

  it('runs the two commands the loop gives it in place of its own', async () => {
    // Arrange
    const options = {
      view: {command: 'x view'},
      checks: {command: 'x checks'},
    };

    // Act
    const outcome = await judge(pullRequest(), GREEN, options);

    // Assert
    expect(outcome.ran).toEqual(['x view', 'x checks']);
    expect(outcome.pass).toBe(true);
  });

  it('passes through real commands that print the recorded answers', async () => {
    // Arrange
    writeFixture(root, 'view.json', pullRequest().output);
    writeFixture(root, 'checks.json', GREEN.output);
    const gate = await loadGate();
    const context = {
      root,
      exec: (command: string) => execCommand(root, command),
      outputs: () => ({}),
      memories: () => [],
    };

    // Act
    const returned: unknown = await gate(context, {
      type: 'custom',
      name: 'pr-ready',
      id: 'pr-ready',
      options: {
        view: {command: printFile('view.json')},
        checks: {command: printFile('checks.json')},
      },
    });

    // Assert
    expect(outcomeSchema.parse(returned)).toMatchObject({pass: true});
  });
});

describe('a pull request that is not ready', () => {
  it('fails where the branch has none', async () => {
    // Arrange
    const view = says('no pull requests found for branch "feature"', 1);

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome).toMatchObject({pass: false});
    expect(outcome.evaluated).not.toBe(false);
    expect(outcome.message).toContain('has no pull request');
    expect(outcome.ran).toEqual([VIEW]);
  });

  it('fails where it was closed without being merged', async () => {
    // Arrange
    const view = pullRequest({state: 'CLOSED'});

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('closed without being merged');
  });

  it('fails on a failed and on a cancelled check, naming each with its address', async () => {
    // Arrange
    const checked = checks(
      check('build', 'fail'),
      check('deploy', 'cancel'),
      check('lint', 'pass')
    );

    // Act
    const outcome = await judge(pullRequest(), checked);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('2 check(s) failed');
    expect(outcome.message).toContain('build (https://ci.example/build)');
    expect(outcome.message).toContain('deploy (https://ci.example/deploy)');
    expect(outcome.message).not.toContain('lint (');
    expect(outcome.evidence).toMatchObject({
      checks: {passed: 1, failed: 2, unfinished: 0, skipped: 0},
    });
  });

  it('names ten failed checks whole, and ten of eleven with one more counted', async () => {
    // Arrange
    const failing = (count: number) =>
      checks(
        ...Array.from({length: count}, (_, index) =>
          check(`job-${String(index + 1).padStart(2, '0')}`, 'fail')
        )
      );

    // Act
    const ten = await judge(pullRequest(), failing(10));
    const eleven = await judge(pullRequest(), failing(11));

    // Assert
    expect(ten.message).toContain('job-10 (');
    expect(ten.message).not.toContain('more');
    expect(eleven.message).toContain('job-10 (');
    expect(eleven.message).not.toContain('job-11 (');
    expect(eleven.message).toContain('and 1 more');
  });

  it('shows a check’s name on one line, cut to 200 characters', async () => {
    // Arrange
    const long = `${'a'.repeat(200)}TAIL`;
    const checked = checks(check(long, 'fail'), check('two\nlines', 'fail'));

    // Act
    const outcome = await judge(pullRequest(), checked);

    // Assert
    expect(outcome.message).toContain(`${'a'.repeat(200)} (`);
    expect(outcome.message).not.toContain('TAIL');
    expect(outcome.message).toContain('two lines (');
  });

  it('fails as still running where a check is unfinished and none failed', async () => {
    // Arrange
    const checked = checks(check('build', 'pending'), check('lint', 'pass'));

    // Act
    const outcome = await judge(pullRequest(), checked);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).not.toBe(false);
    expect(outcome.message).toContain('still running');
    expect(outcome.message).toContain('build');
    expect(outcome.message).not.toContain('failed');
  });

  it('counts a check whose state it does not know as unfinished, never as passed', async () => {
    // Arrange
    const checked = checks(check('build', 'something-new'));

    // Act
    const outcome = await judge(pullRequest(), checked);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('still running');
  });

  it('fails where a reviewer asks for changes, saying how to read the review', async () => {
    // Arrange
    const view = pullRequest({reviewDecision: 'CHANGES_REQUESTED'});

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('asked for changes');
    expect(outcome.message).toContain('gh pr view --comments');
  });

  it('passes over a request for changes where the loop allows it, and says the reviewer has yet to look again', async () => {
    // Arrange
    const view = pullRequest({reviewDecision: 'CHANGES_REQUESTED'});

    // Act
    const outcome = await judge(view, GREEN, {changesRequested: 'allow'});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('has yet to look again');
    expect(outcome.message).not.toContain('no reviewer asks');
  });

  it('fails where it conflicts with its base', async () => {
    // Arrange
    const view = pullRequest({mergeable: 'CONFLICTING'});

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('conflicts with its base');
  });

  it('passes as a draft unless the loop does not allow drafts, and then fails saying it is one', async () => {
    // Arrange
    const view = pullRequest({isDraft: true});

    // Act
    const allowed = await judge(view);
    const refused = await judge(view, GREEN, {allowDraft: false});

    // Assert
    expect([allowed.pass, refused.pass]).toEqual([true, false]);
    expect(refused.message).toContain('is a draft');
  });
});

describe('waiting for checks', () => {
  it('asks again until none is unfinished, where the loop sets a wait', async () => {
    // Arrange
    const running = checks(check('build', 'pending'));

    // Act
    const outcome = await judge(pullRequest(), [running, running, GREEN], {
      waitMinutes: 1,
      intervalMs: 5,
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.ran).toEqual([VIEW, CHECKS, CHECKS, CHECKS]);
  });

  it('gives up after sixty more looks, saying the checks are still running', async () => {
    // Arrange
    const running = checks(check('build', 'pending'));

    // Act
    const outcome = await judge(pullRequest(), running, {
      waitMinutes: 30,
      intervalMs: 1,
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('still running');
    expect(outcome.ran.filter(command => command === CHECKS)).toHaveLength(61);
  });

  it('does not wait where a check has already failed', async () => {
    // Arrange
    const checked = checks(check('build', 'fail'), check('lint', 'pending'));

    // Act
    const outcome = await judge(pullRequest(), checked, {
      waitMinutes: 1,
      intervalMs: 5,
    });

    // Assert
    expect(outcome.message).toContain('1 check(s) failed');
    expect(outcome.ran).toEqual([VIEW, CHECKS]);
  });

  it.each([-1, 31, 1.5, 'soon'])(
    'refuses a wait of %s minutes without asking the code host, saying a person must fix the loop',
    async waitMinutes => {
      // Arrange
      const options = {waitMinutes};

      // Act
      const outcome = await judge(pullRequest(), GREEN, options);

      // Assert
      expect(outcome.pass).toBe(false);
      expect(outcome.message).toContain('waitMinutes');
      expect(outcome.message).toContain('A person must fix it');
      expect(outcome.ran).toEqual([]);
    }
  );

  it('accepts a wait of 0 and of 30 minutes', async () => {
    // Arrange
    const none = {waitMinutes: 0};
    const longest = {waitMinutes: 30, intervalMs: 1};

    // Act
    const first = await judge(pullRequest(), GREEN, none);
    const second = await judge(pullRequest(), GREEN, longest);

    // Assert
    expect([first.pass, second.pass]).toEqual([true, true]);
  });
});

describe('a pull request the gate cannot judge', () => {
  it('is reported so where the tool cannot be started, naming it', async () => {
    // Arrange
    const view = says('gh: command not found', 127);

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('`gh`');
    expect(outcome.message).toContain('lilcaddie does not install');
  });

  it('is reported so where the tool is not signed in', async () => {
    // Arrange
    const view = says(
      'To get started with GitHub CLI, please run:  gh auth login',
      4
    );

    // Act
    const outcome = await judge(view);

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('sign in');
  });

  it('is reported so where the answer cannot be read, with its last 15 lines', async () => {
    // Arrange
    const lines = Array.from(
      {length: 20},
      (_, index) => `row-${String(index + 1).padStart(2, '0')}`
    );

    // Act
    const outcome = await judge(says(lines.join('\n'), 1));

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('row-06');
    expect(outcome.message).toContain('row-20');
    expect(outcome.message).not.toContain('row-05');
  });

  it('is reported so where the checks cannot be read', async () => {
    // Arrange
    const unreadable = says('{"not": "a list"}');

    // Act
    const outcome = await judge(pullRequest(), unreadable);

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
  });

  it('is reported so where the loop requires an approving review and none is given, and passes once one is', async () => {
    // Arrange
    const waiting = pullRequest({reviewDecision: 'REVIEW_REQUIRED'});
    const approved = pullRequest({reviewDecision: 'APPROVED'});
    const options = {requireApproval: true};

    // Act
    const held = await judge(waiting, GREEN, options);
    const given = await judge(approved, GREEN, options);
    const notAsked = await judge(waiting);

    // Assert
    expect(held).toMatchObject({pass: false, evaluated: false});
    expect(held.message).toContain('waits for a reviewer');
    expect([given.pass, notAsked.pass]).toEqual([true, true]);
  });
});
