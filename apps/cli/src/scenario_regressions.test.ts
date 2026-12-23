import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole lilcaddie commands.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-scenario-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function writeProject(): void {
  write('.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        gates: [{type: 'evidence', kind: 'done'}],
        outputs: {count: {type: 'number', required: false}},
      },
    ],
  });
}

describe('numeric options', () => {
  it.each([
    'ledger query --limit abc',
    'ledger query --limit 0',
    'ledger query --limit=-5',
    'ledger query --limit 1.5',
    'ledger query --after abc',
    'activity --limit abc',
    'activity --before abc',
    'memory recall --limit abc',
  ])('"%s" is a usage error, not a silent default', async line => {
    writeProject();
    const result = await lilcaddie(...line.split(' '));
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/must be a whole number of at least [01]/);
    expect(result.err).toMatch(/^usage: /m);
    expect(result.out).toBe('');
  });

  it('accepts whole numbers, including --after 0', async () => {
    writeProject();
    await lilcaddie('start', 'work');
    const page = await lilcaddie(
      'ledger',
      'query',
      '--after',
      '0',
      '--limit',
      '1'
    );
    expect(page.code).toBe(EXIT_OK);
    expect(page.out).toMatch(/next: 1$/);
  });
});

describe('ledger query --kind', () => {
  it('refuses a kind that does not exist and lists the ones that do', async () => {
    writeProject();
    const result = await lilcaddie('ledger', 'query', '--kind', 'run.strated');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /Unknown --kind "run\.strated"\. Kinds: run\.started,/
    );
    const family = await lilcaddie('ledger', 'query', '--kind', 'nope.*');
    expect(family.code).toBe(EXIT_ERROR);
  });

  it('still accepts a kind and a family of kinds', async () => {
    writeProject();
    await lilcaddie('start', 'work');
    expect(
      (await lilcaddie('ledger', 'query', '--kind', 'run.started')).out
    ).toMatch(/run\.started/);
    expect((await lilcaddie('ledger', 'query', '--kind', 'run.*')).out).toMatch(
      /run\.started/
    );
  });
});

describe('reading the record while a definition is broken', () => {
  it('ledger and activity commands still work; commands that need the loops say which file', async () => {
    writeProject();
    await lilcaddie('start', 'work');
    fs.writeFileSync(
      path.join(root, '.lilcaddie/loops/work.json'),
      '{ "name": '
    );
    const status = await lilcaddie('status');
    expect(status.code).toBe(EXIT_ERROR);
    expect(status.err).toMatch(
      /\.lilcaddie\/loops\/work\.json: is not valid JSON/
    );

    expect((await lilcaddie('ledger', 'verify')).out).toMatch(
      /the chain is intact/
    );
    expect(
      (await lilcaddie('ledger', 'query', '--kind', 'run.started')).out
    ).toMatch(/run\.started/);
    const failures = await lilcaddie('activity', '--errors');
    expect(failures.code).toBe(EXIT_OK);
    expect(failures.out).toMatch(/ERROR cli:status/);
    expect((await lilcaddie('activity', 'summary')).out).toMatch(/cli:status/);
  });
});

describe('advance', () => {
  it('a jump to another phase because gates failed is "not yet", and says which gates', async () => {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [
        {id: 'plan'},
        {
          id: 'build',
          onFail: {retry: 0, then: {goto: 'plan'}},
          gates: [{type: 'file', path: 'BUILT'}],
        },
      ],
    });
    await lilcaddie('start', 'work');
    expect((await lilcaddie('advance')).code).toBe(EXIT_OK);
    const jumped = await lilcaddie('advance');
    expect(jumped.code).toBe(EXIT_NOT_YET);
    expect(jumped.out).toMatch(/^goto: .* returning to phase "plan"/);
    expect(jumped.out).toMatch(/✗ file:BUILT/);
  });
});

describe('output set', () => {
  it('reads a number only from a plain decimal', async () => {
    writeProject();
    await lilcaddie('start', 'work');
    expect((await lilcaddie('output', 'set', 'count', '42')).out).toBe(
      'count = 42'
    );
    expect(
      (await lilcaddie('output', 'set', 'count', '--', '-1.5e2')).out
    ).toBe('count = -150');
    for (const notDecimal of ['0x10', ' 42 ', 'Infinity', '1,000']) {
      const result = await lilcaddie('output', 'set', 'count', notDecimal);
      expect(result.code, notDecimal).toBe(EXIT_ERROR);
      expect(result.err).toMatch(/must be a number/);
    }
  });
});

describe('start --goal', () => {
  it('treats an empty goal as no goal', async () => {
    writeProject();
    const started = await lilcaddie('start', 'work', '--goal', '  ');
    expect(started.code).toBe(EXIT_OK);
    expect(started.out).not.toMatch(/\*\*Goal:\*\*/);
  });
});

describe('errors', () => {
  it('do not repeat themselves, and point only at commands that exist', async () => {
    write('.lilcaddie/loops/bad.json', '{ nope');
    const broken = await lilcaddie('loops');
    expect(broken.err.match(/is not valid JSON/g)).toHaveLength(1);
    fs.rmSync(path.join(root, '.lilcaddie/loops/bad.json'));
    writeProject();
    const badId = await lilcaddie('abort', 'garbage');
    expect(badId.err).toMatch(/is not a valid run id/);
    expect(badId.err).not.toMatch(/lilcaddie runs/);
  });
});

describe('a run escalated for a decision', () => {
  const decide = (question: string) =>
    lilcaddie(
      'decide',
      question,
      '--chosen',
      'yes',
      '--rationale',
      'because',
      '--reversibility',
      'one-way',
      '--confidence',
      '0.9'
    );
  const idIn = (text: string): string => /d_[a-z0-9]+/.exec(text)?.[0] ?? '';

  it('says the run still waits after its decisions are settled, and how to release it', async () => {
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await lilcaddie('start', 'work');
    const first = idIn((await decide('Drop the table?')).out);
    const second = idIn((await decide('Delete the bucket?')).out);
    expect((await lilcaddie('advance')).out).toMatch(/^escalated/);

    const approved = await lilcaddie('approve', first);
    expect(approved.out).toMatch(/still escalated: 1 more decision\(s\) wait/);
    const rejected = await lilcaddie('reject', second);
    expect(rejected.out).toMatch(
      /still escalated\. Let it continue with: lilcaddie approve/
    );

    expect((await lilcaddie('approve')).code).toBe(EXIT_OK);
    expect((await lilcaddie('advance')).out).toMatch(/^completed/);
  });

  it('does not tell a stopped agent to "do the work", or count an attempt past the last', async () => {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [
        {
          id: 'do',
          onFail: {retry: 0},
          gates: [{type: 'evidence', kind: 'done'}],
        },
      ],
    });
    await lilcaddie('start', 'work');
    const escalated = await lilcaddie('advance');
    expect(escalated.out).toMatch(/Gates failed once; a human needs to look/);
    const status = (await lilcaddie('status')).out;
    expect(status).toContain('Escalated to a human');
    expect(status).toContain('attempt 1/1');
    expect(status).not.toContain('How to proceed');
    await lilcaddie('approve');
    expect((await lilcaddie('status')).out).toContain('How to proceed');
    await lilcaddie('pause');
    expect((await lilcaddie('status')).out).not.toContain('How to proceed');
  });
});

describe('a directory that is not a project', () => {
  it('is told about `lilcaddie setup` first, as `doctor` says, and `lilcaddie init`, not only how to write a loop by hand', async () => {
    const result = await lilcaddie('status');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('Run `lilcaddie setup`');
    expect(result.err).toContain('`lilcaddie init` creates .lilcaddie/ alone');
  });
});
