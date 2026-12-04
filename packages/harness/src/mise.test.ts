import {readFileSync} from 'node:fs';

import {parse} from 'smol-toml';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';

/**
 * `mise.toml` and `package.json`, at the repository's root, each say which
 * pnpm and which Node this repository is built with. These tests hold the
 * two files to each other, so that `mise run setup` installs what the rest
 * of the repository expects.
 */

const miseSchema = z.object({
  tools: z.object({node: z.string(), pnpm: z.string()}),
  tasks: z.object({
    setup: z.object({run: z.array(z.string())}),
    update: z.object({run: z.array(z.string())}),
    verify: z.object({run: z.string()}),
  }),
});

const packageSchema = z.object({
  packageManager: z.string(),
  engines: z.object({node: z.string()}),
});

const EXACT_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const AT_LEAST = /^>=(\d+)\.(\d+)$/;

function readRoot(name: string): string {
  return readFileSync(new URL(`../../../${name}`, import.meta.url), 'utf8');
}

const mise = miseSchema.parse(parse(readRoot('mise.toml')));
const root = packageSchema.parse(JSON.parse(readRoot('package.json')));

describe('mise.toml', () => {
  it('installs the pnpm that package.json names', () => {
    expect(`pnpm@${mise.tools.pnpm}`).toBe(root.packageManager);
  });

  it('names one exact Node, so an older one already installed is never taken', () => {
    expect(mise.tools.node).toMatch(EXACT_VERSION);
  });

  it('names a Node that package.json accepts', () => {
    const pinned = EXACT_VERSION.exec(mise.tools.node);
    const wanted = AT_LEAST.exec(root.engines.node);
    expect(
      wanted,
      'engines.node is expected to read ">=major.minor"'
    ).not.toBeNull();

    const pinnedMajor = Number(pinned?.[1]);
    const pinnedMinor = Number(pinned?.[2]);
    const wantedMajor = Number(wanted?.[1]);
    const wantedMinor = Number(wanted?.[2]);
    const accepted =
      pinnedMajor > wantedMajor ||
      (pinnedMajor === wantedMajor && pinnedMinor >= wantedMinor);
    expect(
      accepted,
      `mise.toml names Node ${mise.tools.node}; package.json asks for ${root.engines.node}`
    ).toBe(true);
  });

  it('sets a clone up from the lockfile, then builds it', () => {
    expect(mise.tasks.setup.run.slice(0, 2)).toEqual([
      'pnpm install --frozen-lockfile',
      'pnpm build',
    ]);
  });

  it('updates a clone by pulling, then starting setup afresh', () => {
    expect(mise.tasks.update.run.slice(0, 2)).toEqual([
      'git pull --ff-only',
      'mise run setup',
    ]);
  });

  it('runs the same verify as everyone else', () => {
    expect(mise.tasks.verify.run).toBe('pnpm verify');
  });
});
