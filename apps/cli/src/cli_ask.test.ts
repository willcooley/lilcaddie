import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {focusOn} from './guide.js';
import {runIn} from './testing/run.js';

// Each test runs whole lilcaddie commands.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-ask-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('ask', () => {
  it('answers from the guide, and says how to read the rest of a long section', async () => {
    const {out, code} = await lilcaddie('ask', 'how do I write a custom gate?');
    expect(code).toBe(EXIT_OK);
    expect(out).toMatch(/^Custom gates/);
    expect(out).toMatch(/\.lilcaddie\/gates\/<name>\.mjs/);
    expect(out).toMatch(/more line\(s\) of this section: add --more\./);

    const whole = await lilcaddie(
      'ask',
      'how do I write a custom gate?',
      '--more'
    );
    expect(whole.out.length).toBeGreaterThan(out.length);
    expect(whole.out).not.toMatch(/add --more/);
  });

  it('names the commands that go with a question', async () => {
    const {out} = await lilcaddie('ask', 'check this repository is set up');
    expect(out).toMatch(/^ {2}lilcaddie doctor \[--away\]$/m);
  });

  it('says so when the guide has nothing, and does not guess', async () => {
    const {out, code} = await lilcaddie('ask', 'kubernetes ingress');
    expect(code).toBe(EXIT_OK);
    expect(out).toMatch(
      /Nothing in lilcaddie's guide fits “kubernetes ingress”/
    );
    expect(out).toMatch(/lilcaddie help/);
  });

  it('needs a question, and neither a project nor a record', async () => {
    const empty = await lilcaddie('ask');
    expect(empty.code).toBe(EXIT_ERROR);
    expect(empty.err).toMatch(/Ask something, in quotes/);
    await lilcaddie('ask', 'what is a gate');
    expect(fs.readdirSync(root)).toEqual([]);
  });
});

describe('focusOn', () => {
  const body = [
    'The commands:',
    '',
    '| Command | Does |',
    '| ------- | ---- |',
    '| `lilcaddie view` | Opens a page of the work across your repositories |',
    '| `lilcaddie init` | Creates the project |',
    '',
    'More below.',
  ].join('\n');

  it('cuts a table to the rows a question is about, keeping its header and the text around it', () => {
    expect(focusOn(body, 'see work across repositories').split('\n')).toEqual([
      'The commands:',
      '',
      '| Command | Does |',
      '| ------- | ---- |',
      '| `lilcaddie view` | Opens a page of the work across your repositories |',
      '',
      'More below.',
    ]);
  });

  it('leaves a table whole when none of its rows fit', () => {
    expect(focusOn(body, 'kubernetes ingress')).toBe(body);
  });
});
