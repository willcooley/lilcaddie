import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {THEME} from '@lilcaddie/shared';
import {allowLongTests, clearLilCaddieEnv, stubHome} from '@lilcaddie/testing';

import {BANNER, isBannerLine} from './banner.js';
import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';
import {paintLine} from './theme.js';

allowLongTests();

const HEADLINE = 'lilcaddie — loops, gates and memory for coding agents';
const shown = BANNER.map(line => `  ${line}`);

function colourOf(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `38;2;${value >> 16};${(value >> 8) & 0xff};${value & 0xff}m`;
}

function plain(text: string): string {
  return text
    .split('\u001b[')
    .map((part, index) =>
      index === 0 ? part : part.slice(part.indexOf('m') + 1)
    )
    .join('');
}

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-banner-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('the banner', () => {
  it('opens help for a person at a terminal, above the headline', async () => {
    const {out, code} = await runIn(
      root,
      ['help'],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    expect(code).toBe(EXIT_OK);
    const lines = out.split('\n');
    expect(lines.slice(0, shown.length + 3)).toEqual([
      '',
      ...shown,
      '',
      HEADLINE,
    ]);
  });

  it('is left out of help that is piped or kept in a file', async () => {
    const {out} = await runIn(root, ['help']);

    expect(out.split('\n')[0]).toBe(HEADLINE);
    for (const line of shown) expect(out).not.toContain(line);
  });

  it('opens an install at a terminal, and is left out of one that is not', async () => {
    const at = await runIn(
      root,
      ['install', '--harness', 'claude'],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );
    const piped = await runIn(root, ['install', '--harness', 'claude']);

    expect(at.code).toBe(EXIT_OK);
    expect(at.out.split('\n').slice(1, shown.length + 1)).toEqual(shown);
    expect(piped.code).toBe(EXIT_OK);
    for (const line of shown) expect(piped.out).not.toContain(line);
  });

  it('is left out of an install that only says what it would do', async () => {
    const {out} = await runIn(
      root,
      ['install', '--harness', 'claude', '--dry-run'],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    for (const line of shown) expect(out).not.toContain(line);
  });

  it('is shaded from the accent colour to the proceed colour, with the characters unchanged', () => {
    for (const mode of ['dark', 'light'] as const) {
      const palette = THEME[mode];
      const widest = shown.reduce((a, b) => (a.length >= b.length ? a : b));
      const painted = paintLine(widest, palette);

      expect(plain(painted)).toBe(widest);
      expect(painted.indexOf(colourOf(palette.accent))).toBeGreaterThan(-1);
      expect(painted.lastIndexOf(colourOf(palette.proceed))).toBeGreaterThan(
        painted.indexOf(colourOf(palette.accent))
      );
      for (const line of shown) {
        expect(plain(paintLine(line, palette))).toBe(line);
      }
    }
  });

  it('is told apart from other lines by what it says, not by its characters', () => {
    expect(isBannerLine(shown[0] ?? '')).toBe(true);
    expect(isBannerLine('  █ █')).toBe(false);
    expect(isBannerLine(BANNER[0])).toBe(false);
    expect(paintLine('  █ █', THEME.dark)).toBe('  █ █');
  });
});
