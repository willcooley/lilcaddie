import {execFileSync, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {openProject, type Engine, type OpenProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  printFile,
  writeFixture,
} from '@lilcaddie/testing';

import {findFlow, installFlow} from './flows.js';

allowLongTests();

const IDENTITY = [
  '-c',
  'user.name=test',
  '-c',
  'user.email=test@example.invalid',
];
const SLUG = 'pr-7-plus-sign';
const DOCS = `docs/pr-sync/${SLUG}`;
const PULL = 'https://github.com/acme/web/pull/7';
const THREAD = `${PULL}#discussion_r11`;
const LOOP = '.lilcaddie/loops/pr-sync.json';
const STAND_INS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'pr-threads': {view: 'stub-view.json', threads: 'stub-threads.json'},
  'pr-synced': {view: 'stub-view.json'},
  'pr-ready': {view: 'stub-view.json', checks: 'stub-checks.json'},
};

const loopSchema = z.looseObject({
  phases: z.array(
    z.looseObject({
      gates: z.array(
        z.looseObject({
          name: z.string().optional(),
          options: z.record(z.string(), z.unknown()).optional(),
        })
      ),
    })
  ),
});

let root: string;
let remote: string;
const sessions: OpenProject[] = [];

function git(...args: string[]): void {
  execFileSync('git', [...IDENTITY, ...args], {cwd: root, stdio: 'ignore'});
}

function gitCode(...args: string[]): number | null {
  return spawnSync('git', [...IDENTITY, ...args], {cwd: root, stdio: 'ignore'})
    .status;
}

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function threadsSay(latestBy: string): void {
  write(
    'stub-threads.json',
    JSON.stringify({
      data: {
        viewer: {login: 'me'},
        repository: {
          pullRequest: {
            reviewThreads: {
              pageInfo: {hasNextPage: false},
              nodes: [
                {
                  isResolved: false,
                  path: 'src/login.js',
                  line: 1,
                  opened: {nodes: [{url: THREAD, author: {login: 'rae'}}]},
                  latest: {nodes: [{author: {login: latestBy}}]},
                },
              ],
            },
          },
        },
      },
    })
  );
}

function standInForTheCodeHost(): void {
  const file = path.join(root, LOOP);
  const loop = loopSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  for (const phase of loop.phases) {
    for (const gate of phase.gates) {
      const files = STAND_INS[gate.name ?? ''];
      if (files === undefined) continue;
      gate.options = {
        ...gate.options,
        ...Object.fromEntries(
          Object.entries(files).map(([option, stub]) => [
            option,
            {command: printFile(stub)},
          ])
        ),
      };
    }
  }
  fs.writeFileSync(file, JSON.stringify(loop, null, 2));
  write(
    'stub-view.json',
    JSON.stringify({
      number: 7,
      url: PULL,
      state: 'OPEN',
      isDraft: false,
      mergeable: 'MERGEABLE',
      reviewDecision: 'CHANGES_REQUESTED',
      baseRefName: 'main',
      headRefOid: 'abc123',
    })
  );
  write(
    'stub-checks.json',
    JSON.stringify([{name: 'build', bucket: 'pass', link: 'https://ci/1'}])
  );
  threadsSay('rae');
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-pr-sync-'));
  remote = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-pr-sync-origin-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
  installFlow(root, findFlow('pr-sync', root), {
    variables: {test_command: printFile('GREEN'), test_report: ''},
  });
  standInForTheCodeHost();
  write('.gitignore', '.lilcaddie/state/\nstub-*.json\n');
  write('GREEN', 'tests pass\n');
  write('src/login.js', 'export const login = () => false;\n');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main'], {cwd: remote});
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', remote);
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  git('push', '-q', 'origin', 'main');
  git('checkout', '-q', '-b', 'plus-sign');
  write('src/login.js', 'export const login = email => email.includes("+");\n');
  git('commit', '-q', '-am', 'Emails with a plus sign log in');
  git('checkout', '-q', 'main');
  write('src/login.js', 'export const login = () => Boolean(session);\n');
  git('commit', '-q', '-am', 'Log in from the session');
  git('push', '-q', 'origin', 'main');
  git('checkout', '-q', 'plus-sign');
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(remote, {recursive: true, force: true});
});

function engine(): Engine {
  const session = openProject(root);
  sessions.push(session);
  return session.engine;
}

async function refusal(run: Engine): Promise<string> {
  const advanced = await run.advance();
  if (advanced.outcome === 'concurrent' || advanced.outcome === 'not-active') {
    return advanced.outcome;
  }
  return advanced.results
    .filter(result => !result.pass)
    .map(result => result.message)
    .join(' | ');
}

function started(): Engine {
  const run = engine();
  run.startRun('pr-sync', {goal: 'Bring pull request 7 up to date'});
  run.setOutput('slug', SLUG);
  return run;
}

const survey = (comments: string): string =>
  [
    '## The pull request',
    `#7 ${PULL}, onto main. Emails with a plus sign log in.`,
    '',
    '## Comments',
    comments,
    '',
    '## Conflicts',
    'src/login.js conflicts with main.',
    '',
    '## Checks',
    'None: all passed.',
    '',
  ].join('\n');

async function surveyed(): Promise<Engine> {
  const run = started();
  write(
    `${DOCS}/survey.md`,
    survey(`- C-1 rae, src/login.js:1, ${THREAD}: handle a missing email.`)
  );
  expect((await run.advance()).outcome).toBe('advanced');
  expect(run.status().phase?.id).toBe('sync');
  return run;
}

function mergeTheBase(): void {
  git('fetch', '-q', 'origin', 'main');
  expect(gitCode('merge', 'FETCH_HEAD')).toBe(1);
}

function resolveTheConflict(): void {
  write(
    'src/login.js',
    'export const login = email => Boolean(session) && email.includes("+");\n'
  );
  git('add', 'src/login.js');
  git('commit', '-q', '--no-edit');
  write(
    `${DOCS}/sync.md`,
    '## What conflicted\nsrc/login.js.\n\n## How each was resolved\nKept the session check and the plus sign.\n'
  );
}

async function synced(): Promise<Engine> {
  const run = await surveyed();
  mergeTheBase();
  resolveTheConflict();
  expect((await run.advance()).outcome).toBe('advanced');
  expect(run.status().phase?.id).toBe('investigate');
  return run;
}

describe('the pr-sync flow, run', () => {
  it('takes a pull request from its comments and conflict to answered threads, with a person’s approval before anything goes out', async () => {
    const run = await synced();

    write(
      `${DOCS}/investigation.md`,
      '## Findings\n- C-1: right, login throws on undefined. Verdict: fix.\n\n## Questions\nNone.\n'
    );
    expect((await run.advance()).outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('fix');

    write(
      'src/login.js',
      'export const login = email => Boolean(session) && Boolean(email?.includes("+"));\n'
    );
    git('commit', '-q', '-am', 'C-1: a missing email does not log in');
    write(
      `${DOCS}/resolution.md`,
      `## Resolutions\n- C-1: fixed in src/login.js.\n\n## Replies\n- C-1 ${THREAD}: Fixed, a missing email no longer throws.\n`
    );
    expect((await run.advance()).outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('publish');

    expect((await run.advance()).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    expect(await refusal(run)).toMatch(/1 of the 1 review thread\(s\).*wait/);
    expect(run.status().phase?.id).toBe('publish');
    threadsSay('me');
    expect((await run.advance()).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
  });

  it('wants every open review thread in the survey, by its address', async () => {
    const run = started();
    write(`${DOCS}/survey.md`, survey('- C-1 rae: handle a missing email.'));

    const said = await refusal(run);

    expect(said).toMatch(/leaves out 1 of the 1 open review thread/);
    expect(said).toContain(THREAD);
    expect(run.status().phase?.id).toBe('survey');
  });

  it('does not take the survey phase’s word for code: only its notes may change there', async () => {
    const run = started();
    write(`${DOCS}/survey.md`, survey(`- C-1 ${THREAD}: a missing email.`));
    write('src/login.js', 'export const login = () => true;\n');

    await run.advance();

    expect(run.status().phase?.id).toBe('survey');
  });

  it('holds the sync phase until the base is merged in', async () => {
    const run = await surveyed();
    write(
      `${DOCS}/sync.md`,
      '## What conflicted\nNone.\n\n## How each was resolved\nNone.\n'
    );

    expect(await refusal(run)).toMatch(
      /does not hold the latest commit of origin\/main/
    );
  });

  it('holds the sync phase while a conflict is unresolved, naming the file', async () => {
    const run = await surveyed();
    mergeTheBase();

    expect(await refusal(run)).toMatch(
      /1 file\(s\) still hold an unresolved conflict: src\/login\.js/
    );
  });

  it('wants a finding and a reply for every comment the survey numbered', async () => {
    const run = await synced();
    write(
      `${DOCS}/investigation.md`,
      '## Findings\nLooked at it.\n\n## Questions\nNone.\n'
    );

    expect(await refusal(run)).toMatch(/does not mention C-1/);
  });
});
